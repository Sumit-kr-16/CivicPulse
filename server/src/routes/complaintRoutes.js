import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET, RESOLUTION_GEOFENCE_METERS, UPLOADS_DIR } from '../config/env.js';
import { db } from '../db/index.js';
import { authenticateToken, requireAdmin, requireRole, normalizeRole } from '../middleware/auth.js';
import { cacheMiddleware, invalidateCache } from '../middleware/systemDesign.js';
import { isLiveEmailActive, sendOfficeAlertEmail } from '../services/emailService.js';
import { notifyUser } from '../services/notificationService.js';
import { resolveShard, pickShardNode, findNearestOffice, haversineKm, loadGovernmentOffices } from '../services/shardingService.js';
import { analyzeCivicEvidence, normalizeVoiceGrievance } from '../services/aiTriageService.js';
import { resolveCanonicalIssue, normalizeDepartmentName, getDepartmentForCategory } from '../services/issueCatalogueService.js';
import { enqueueBackgroundJob } from '../jobs/taskQueue.js';
import { appendBlock } from '../services/blockchainService.js';

function loadLocalImageBuffer(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  if (imageUrl.startsWith('data:image/')) {
    const match = imageUrl.match(/^data:image\/[^;]+;base64,(.+)$/i);
    return match ? Buffer.from(match[1], 'base64') : null;
  }
  if (imageUrl.startsWith('/uploads/')) {
    const fname = path.basename(imageUrl);
    const fpath = path.join(UPLOADS_DIR, fname);
    if (fs.existsSync(fpath)) return fs.readFileSync(fpath);
  }
  return null;
}

const router = Router();

router.post('/voice-nlp', authenticateToken, async (req, res) => {
  try {
    const { transcript = '', languageCode = 'en-IN', languageName = 'English (India)', issueTitle = '' } = req.body || {};
    if (!String(transcript).trim()) {
      return res.status(400).json({ error: 'Voice transcript cannot be empty.' });
    }
    const result = await normalizeVoiceGrievance({ transcript, languageCode, languageName, issueTitle });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to process voice description.' });
  }
});

router.get('/', cacheMiddleware(15), async (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  let requester = null;
  if (token) {
    try {
      requester = jwt.verify(token, JWT_SECRET);
    } catch {}
  }

  const { status, category, department, ward, search, shardId, organizationId, lat, lng, radiusKm, limit, offset } = req.query;
  const resolvedShard =
    shardId && shardId !== 'All'
      ? shardId
      : lat && lng
        ? resolveShard({ latitude: lat, longitude: lng })
        : undefined;

  const filter = {
    status,
    category,
    department,
    ward,
    search,
    shardId: resolvedShard,
    organizationId: organizationId || requester?.organizationId,
    lat: lat !== undefined ? Number(lat) : undefined,
    lng: lng !== undefined ? Number(lng) : undefined,
    radiusKm: radiusKm !== undefined ? Number(radiusKm) : undefined,
    limit: limit !== undefined ? Number(limit) : 50,
    offset: offset !== undefined ? Number(offset) : 0
  };

  if (requester) {
    const rbac = normalizeRole(requester.rbacRole || requester.role);
    if (rbac === 'FIELD_WORKER') {
      filter.assignedWorkerId = requester.id;
    } else if (rbac === 'CITIZEN') {
      filter.userId = requester.id;
    }
  } else if (req.query.userId) {
    filter.userId = req.query.userId;
  }

  const activeShard = resolvedShard || 'global';
  res.setHeader('X-CivicPulse-Shard', activeShard);
  res.setHeader('X-CivicPulse-Node', pickShardNode(resolvedShard || 'shard_west'));

  const complaints = await db.getComplaints(filter);
  res.json(complaints);
});

router.get('/:id', authenticateToken, async (req, res) => {
  const complaint = await db.getComplaintById(req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
  const rbac = normalizeRole(req.user.rbacRole || req.user.role);
  if (rbac === 'CITIZEN' && complaint.userId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied for this complaint' });
  }
  if (rbac === 'FIELD_WORKER' && complaint.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied for unassigned complaint' });
  }
  res.json(complaint);
});

router.post('/', authenticateToken, async (req, res) => {
  const {
    issueId,
    issueTitle,
    category,
    department,
    severity,
    description,
    latitude,
    longitude,
    accuracy,
    address,
    ward,
    state,
    city,
    shardId,
    imageUrl,
    geotagVerified
  } = req.body;

  const cleanTitle = typeof issueTitle === 'string' ? issueTitle.trim() : '';
  const cleanDescription = typeof description === 'string' ? description.trim() : '';
  const latNum = Number(latitude);
  const lngNum = Number(longitude);

  if (!cleanTitle || latitude == null || longitude == null || !imageUrl) {
    return res.status(400).json({
      error: 'Issue title, GPS coordinates (latitude, longitude), and geotagged image are required'
    });
  }
  if (cleanTitle.length < 3 || cleanTitle.length > 200) {
    return res.status(400).json({ error: 'Issue title must be between 3 and 200 characters' });
  }
  if (cleanDescription.length > 2000) {
    return res.status(400).json({ error: 'Description cannot exceed 2000 characters' });
  }
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180 || (latNum === 0 && lngNum === 0)) {
    return res.status(400).json({
      error: 'Invalid GPS coordinates provided. Please enable location or select a valid point on the map.'
    });
  }
  if (
    typeof imageUrl !== 'string' ||
    (!imageUrl.startsWith('data:image/') && !imageUrl.startsWith('/uploads/') && !imageUrl.startsWith('http://') && !imageUrl.startsWith('https://'))
  ) {
    return res.status(400).json({ error: 'A valid geotagged image URL or upload is required' });
  }

  const currentUser = await db.findUserById(req.user.id);
  const effectiveUserId = currentUser ? currentUser.id : req.user.id;
  if (currentUser && !currentUser.dpdpConsentAt) {
    await db.recordDpdpConsent(effectiveUserId);
  }
  const organizationId = req.body.organizationId || currentUser?.organizationId || 'org_gov_default';
  const resolvedShard = shardId || resolveShard({ latitude: latNum, longitude: lngNum, state, address });

  // Anti-spam & duplicate prevention (per-user cooldown, daily cap, open cap, nearby duplicate)
  const COOLDOWN_MS = 5 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const MAX_PER_DAY = 5;
  const MAX_OPEN_ACTIVE = 10;
  const nowMs = Date.now();

  const userComplaints = await db.getComplaints({ userId: effectiveUserId, limit: 50 });

  if (userComplaints.length > 0) {
    const latestTs = new Date(userComplaints[0].createdAt).getTime();
    if (Number.isFinite(latestTs) && nowMs - latestTs < COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((COOLDOWN_MS - (nowMs - latestTs)) / 1000);
      const mins = Math.floor(retryAfterSeconds / 60);
      const secs = retryAfterSeconds % 60;
      return res.status(429).json({
        error: `Please wait ${mins > 0 ? `${mins}m ` : ''}${secs}s before submitting another grievance (anti-spam cooldown).`,
        retryAfterSeconds
      });
    }

    const last24hCount = userComplaints.filter(c => {
      const ts = new Date(c.createdAt).getTime();
      return Number.isFinite(ts) && nowMs - ts < DAY_MS;
    }).length;
    if (last24hCount >= MAX_PER_DAY) {
      return res.status(429).json({
        error: `Daily submission limit reached (${MAX_PER_DAY} grievances per 24 hours). Please track your existing issues.`
      });
    }

    const openComplaints = userComplaints.filter(c => c.status !== 'Resolved' && c.status !== 'Rejected');
    if (openComplaints.length >= MAX_OPEN_ACTIVE) {
      return res.status(429).json({
        error: `You already have ${MAX_OPEN_ACTIVE} active unresolved grievances. Please wait for existing issues to be resolved before filing more.`
      });
    }

    const userDup = openComplaints.find(c => {
      const sameIssue =
        (issueId && c.issueId && c.issueId === issueId) ||
        c.issueTitle.toLowerCase() === cleanTitle.toLowerCase() ||
        (category && c.category === category);
      if (!sameIssue) return false;
      const distKm = haversineKm(latNum, lngNum, Number(c.latitude), Number(c.longitude));
      return Number.isFinite(distKm) && distKm <= 0.1;
    });
    if (userDup) {
      return res.status(409).json({
        error: `Duplicate grievance: you already have an active "${userDup.issueTitle}" report nearby (${userDup.id}, status: ${userDup.status}). Please track that ticket instead.`,
        duplicateDetected: true,
        isOwnReport: true,
        matchingComplaint: userDup
      });
    }
  }

  const shardComplaints = await db.getComplaints({ shardId: resolvedShard, limit: 50 });
  const areaDup = shardComplaints.find(c => {
    if (c.status === 'Resolved' || c.status === 'Rejected') return false;
    const ts = new Date(c.createdAt).getTime();
    if (!Number.isFinite(ts) || nowMs - ts > DAY_MS) return false;
    const sameIssue =
      (issueId && c.issueId && c.issueId === issueId) ||
      c.issueTitle.toLowerCase() === cleanTitle.toLowerCase();
    if (!sameIssue) return false;
    const distKm = haversineKm(latNum, lngNum, Number(c.latitude), Number(c.longitude));
    return Number.isFinite(distKm) && distKm <= 0.05;
  });
  if (areaDup) {
    return res.status(409).json({
      error: `This issue was already reported at this exact location (${areaDup.id}, status: ${areaDup.status}). You can confirm & upvote the existing ticket below.`,
      duplicateDetected: true,
      isOwnReport: areaDup.userId === effectiveUserId,
      matchingComplaint: areaDup
    });
  }

  const canonical = resolveCanonicalIssue({ issueId, issueTitle: cleanTitle, category });
  const effectiveCategory = canonical.canonicalCategory || category || '';
  const effectiveDepartment =
    (canonical.matched ? canonical.canonicalDepartment : null) ||
    normalizeDepartmentName(department) ||
    getDepartmentForCategory(effectiveCategory) ||
    'Central Municipal Administration';

  const aiMetadata =
    req.body.aiMetadata ||
    (await analyzeCivicEvidence({
      imageBuffer: loadLocalImageBuffer(imageUrl),
      issueId: canonical.canonicalIssueId || issueId || '',
      issueTitle: cleanTitle,
      category: effectiveCategory,
      description: cleanDescription,
      severity
    }));

  const allowedSeverities = ['Low', 'Medium', 'High', 'Critical Crisis'];
  const effectiveSeverity = severity || aiMetadata?.suggestedSeverity || 'Medium';
  const normalizedSeverity = allowedSeverities.includes(effectiveSeverity) ? effectiveSeverity : 'Medium';

  const offices = loadGovernmentOffices();
  const nearestOffice = findNearestOffice(offices, {
    latitude: latNum,
    longitude: lngNum,
    department: effectiveDepartment,
    shardId: resolvedShard
  });

  const routedOffice = nearestOffice
    ? { ...nearestOffice, alertSentAt: new Date().toISOString() }
    : null;

  const complaint = await db.createComplaint({
    userId: effectiveUserId,
    userName: currentUser ? currentUser.name : req.user.name,
    userEmail: currentUser ? currentUser.email : req.user.email,
    userPhone: currentUser ? currentUser.phone : '',
    issueId,
    issueTitle: cleanTitle,
    category: effectiveCategory,
    department: effectiveDepartment,
    severity: normalizedSeverity,
    description: cleanDescription,
    latitude: latNum,
    longitude: lngNum,
    accuracy,
    address,
    ward: ward || currentUser?.ward || 'Ward 1 - Central',
    state: state || nearestOffice?.state || '',
    city: city || nearestOffice?.city || '',
    organizationId,
    shardId: resolvedShard,
    routedOffice,
    aiMetadata,
    imageUrl,
    geotagVerified
  });

  await appendBlock(db, {
    shardId: resolvedShard,
    complaintId: complaint.id,
    eventType: 'CREATED',
    actorRole: normalizeRole(req.user.role || 'citizen'),
    data: {
      status: complaint.status,
      category: complaint.category,
      h3_index: complaint.routedOffice?.complaintH3Res7 || null,
      lat: complaint.latitude,
      lng: complaint.longitude,
      mediaHash: req.body.mediaHash || req.body.aiMetadata?.mediaHash || null
    }
  });

  invalidateCache(['/api/complaints', '/api/stats', '/api/admin/analytics']);

  enqueueBackgroundJob(`office-alert-${complaint.id}`, async () => {
    if (routedOffice) {
      await Promise.resolve(sendOfficeAlertEmail(complaint, routedOffice));
    }
    await db.createOfficeNotification({
      complaintId: complaint.id,
      shardId: resolvedShard,
      officeId: routedOffice?.officeId || '',
      officeName: routedOffice?.name || `${city || ward || 'Regional'} Municipal Office`,
      officeEmail: routedOffice?.email || '',
      city: complaint.city || routedOffice?.city || '',
      state: complaint.state || routedOffice?.state || '',
      ward: complaint.ward || '',
      issueTitle: complaint.issueTitle,
      category: complaint.category || '',
      severity: complaint.severity || 'Medium',
      distanceMeters: routedOffice?.distanceMeters || 0,
      bearing: routedOffice?.bearingFromOffice || '',
      channel: isLiveEmailActive() && routedOffice?.email ? 'in_app+email' : 'in_app'
    });
  });

  res.status(201).json(complaint);
});

// Crowd-Upvote Deduplication: Confirm & support an existing nearby grievance
router.post('/:id/support', authenticateToken, async (req, res) => {
  const currentUser = await db.findUserById(req.user.id);
  const result = await db.addComplaintSupporter({
    complaintId: req.params.id,
    userId: currentUser ? currentUser.id : req.user.id,
    userName: currentUser ? currentUser.name : req.user.name,
    evidenceImageUrl: req.body?.evidenceImageUrl || null,
    comment: typeof req.body?.comment === 'string' ? req.body.comment.trim() : ''
  });

  if (result.error) {
    return res.status(result.status || 400).json({ error: result.error });
  }

  await db.logAudit({
    organizationId: result.complaint.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'COMPLAINT_CROWD_UPVOTED',
    entityType: 'complaint',
    entityId: result.complaint.id,
    details: { supporterCount: result.complaint.supporterCount, severity: result.complaint.severity }
  });

  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(result.complaint);
});

router.patch('/:id/status', requireAdmin, async (req, res) => {
  const { status, actionTitle, comment, adminNotes } = req.body;
  const adminUser = await db.findUserById(req.user.id);
  const updated = await db.updateComplaintStatus(
    req.params.id,
    { status, actionTitle, comment, adminNotes },
    adminUser
  );
  if (!updated) return res.status(404).json({ error: 'Complaint not found' });
  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'COMPLAINT_STATUS_UPDATED',
    entityType: 'complaint',
    entityId: updated.id,
    details: { status, actionTitle }
  });
  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: updated.status === 'Resolved' ? 'RESOLVED' : updated.status === 'Escalated' ? 'SLA_ESCALATED' : 'ASSIGNED',
    actorRole: 'ADMIN',
    data: {
      status: updated.status,
      action_title: actionTitle || null
    }
  });
  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

router.post('/:id/resolve', requireAdmin, async (req, res) => {
  const { resolvedImageUrl, notes, latitude, longitude } = req.body;
  if (!resolvedImageUrl) {
    return res.status(400).json({ error: 'Resolution proof photo is required to close the issue' });
  }
  const adminUser = await db.findUserById(req.user.id);
  const updated = await db.updateComplaintStatus(
    req.params.id,
    {
      status: 'Resolved',
      actionTitle: 'Resolution Verified & Closed',
      comment: notes || 'Admin verified site repair and uploaded geotagged proof image.',
      adminNotes: notes,
      resolutionProof: {
        imageUrl: resolvedImageUrl,
        notes,
        latitude,
        longitude
      }
    },
    adminUser
  );
  if (!updated) return res.status(404).json({ error: 'Complaint not found' });
  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'COMPLAINT_RESOLVED',
    entityType: 'complaint',
    entityId: updated.id,
    details: { notes }
  });
  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: 'RESOLVED',
    actorRole: 'ADMIN',
    data: {
      status: updated.status,
      resolution_mediaHash: req.body.resolutionMediaHash || null
    }
  });
  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

// Admin: Assign complaint to a Field Worker
router.post('/:id/assign', requireAdmin, async (req, res) => {
  const { workerId } = req.body;
  if (!workerId) {
    return res.status(400).json({ error: 'workerId is required' });
  }
  const worker = await db.findUserById(workerId);
  if (!worker || normalizeRole(worker.role) !== 'FIELD_WORKER') {
    return res.status(404).json({ error: 'Field worker not found' });
  }
  const adminUser = await db.findUserById(req.user.id);
  const updated = await db.assignComplaintWorker(req.params.id, worker, adminUser);
  if (!updated) return res.status(404).json({ error: 'Complaint not found' });

  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'COMPLAINT_ASSIGNED_WORKER',
    entityType: 'complaint',
    entityId: updated.id,
    details: { workerId: worker.id, workerEmail: worker.email }
  });
  await notifyUser({
    userId: worker.id,
    complaintId: updated.id,
    title: 'New Field Job Assigned',
    message: `${updated.id}: ${updated.issueTitle} (${updated.ward})`,
    type: 'info'
  });
  await notifyUser({
    userId: updated.userId,
    complaintId: updated.id,
    title: 'Field Engineer Assigned',
    message: `${worker.name} has been assigned to your grievance ${updated.id}.`,
    type: 'info'
  });

  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: 'ASSIGNED',
    actorRole: 'ADMIN',
    data: {
      status: updated.status,
      assigned_worker_id: worker.id,
      shard_id: updated.shardId || 'shard_west'
    }
  });

  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

// Field Worker (or Admin): Update assigned job status to In Progress
router.patch('/:id/worker-status', requireRole(['FIELD_WORKER', 'DEPT_ADMIN', 'SUPER_ADMIN']), async (req, res) => {
  const existing = await db.getComplaintById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });

  const rbac = normalizeRole(req.user.rbacRole || req.user.role);
  if (rbac === 'FIELD_WORKER' && existing.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned field worker can update this ticket' });
  }

  const { status = 'In Progress', comment = '' } = req.body;
  if (!['In Progress', 'Assigned'].includes(status)) {
    return res.status(400).json({ error: 'Field workers may only update status to In Progress' });
  }
  const workerUser = await db.findUserById(req.user.id);
  const updated = await db.updateComplaintStatus(
    req.params.id,
    {
      status,
      actionTitle: 'Field Engineer On-Site',
      comment: comment || 'Assigned field engineer started on-site repair.'
    },
    workerUser
  );
  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'WORKER_STATUS_UPDATED',
    entityType: 'complaint',
    entityId: updated.id,
    details: { status }
  });
  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: 'ASSIGNED',
    actorRole: rbac === 'FIELD_WORKER' ? 'FIELD_WORKER' : 'ADMIN',
    data: {
      status: updated.status
    }
  });
  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

// Field Worker (or Admin): Submit Geofenced (<=50m) Live After-Photo Proof -> Pending Verification
router.post('/:id/worker-resolve', requireRole(['FIELD_WORKER', 'DEPT_ADMIN', 'SUPER_ADMIN']), async (req, res) => {
  const existing = await db.getComplaintById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });

  const rbac = normalizeRole(req.user.rbacRole || req.user.role);
  if (rbac === 'FIELD_WORKER' && existing.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned field worker can submit resolution proof' });
  }

  const { afterImageUrl, afterLocation, notes } = req.body;
  const afterLat = Number(afterLocation?.latitude);
  const afterLng = Number(afterLocation?.longitude);

  if (!afterImageUrl || typeof afterImageUrl !== 'string') {
    return res.status(400).json({ error: 'Live geotagged After-photo is required' });
  }
  if (!Number.isFinite(afterLat) || !Number.isFinite(afterLng) || (afterLat === 0 && afterLng === 0)) {
    return res.status(400).json({ error: 'Valid GPS afterLocation (latitude, longitude) is required' });
  }

  const distKm = haversineKm(Number(existing.latitude), Number(existing.longitude), afterLat, afterLng);
  const distMeters = Math.round(distKm * 1000);
  if (!Number.isFinite(distMeters) || distMeters > RESOLUTION_GEOFENCE_METERS) {
    return res.status(400).json({
      error: `Geofence check failed: You are ${distMeters}m away from the issue site. Must be within ${RESOLUTION_GEOFENCE_METERS}m to submit resolution proof.`,
      distanceMeters: distMeters,
      maxMeters: RESOLUTION_GEOFENCE_METERS
    });
  }

  const workerUser = await db.findUserById(req.user.id);
  const updated = await db.submitWorkerResolution(req.params.id, {
    afterImageUrl,
    afterLat,
    afterLng,
    distanceMeters: distMeters,
    notes,
    workerUser
  });

  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'WORKER_SUBMITTED_PROOF',
    entityType: 'complaint',
    entityId: updated.id,
    details: { distanceMeters: distMeters, status: 'Pending Verification' }
  });
  await notifyUser({
    userId: updated.userId,
    complaintId: updated.id,
    title: 'Action Needed: Verify Repair',
    message: `Field engineer submitted geotagged After-photo for ${updated.id}. Please confirm or reopen within 48h.`,
    type: 'success'
  });

  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: 'FIELD_PROOF',
    actorRole: rbac === 'FIELD_WORKER' ? 'FIELD_WORKER' : 'ADMIN',
    data: {
      status: updated.status,
      worker_lat: afterLat,
      worker_lng: afterLng,
      distance_m: distMeters,
      resolution_mediaHash: req.body.resolutionMediaHash || null
    }
  });

  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

// Citizen 48-Hour Verification Loop: Confirm Resolved or Reopen with mandatory reason
router.post('/:id/citizen-verify', authenticateToken, async (req, res) => {
  const existing = await db.getComplaintById(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });

  if (existing.userId !== req.user.id) {
    return res.status(403).json({ error: 'Only the original reporting citizen can verify or reopen this grievance' });
  }
  if (existing.status !== 'Pending Verification') {
    return res.status(400).json({ error: 'This grievance is not awaiting citizen verification' });
  }

  const { action, reason } = req.body;
  if (!['confirm', 'reopen'].includes(action)) {
    return res.status(400).json({ error: 'action must be "confirm" or "reopen"' });
  }
  if (action === 'reopen' && (!reason || reason.trim().length < 5)) {
    return res.status(400).json({ error: 'Please provide a reason (at least 5 characters) to reopen the issue' });
  }

  const citizenUser = await db.findUserById(req.user.id);
  const updated = await db.citizenVerifyComplaint(req.params.id, {
    action,
    reason: (reason || '').trim(),
    citizenUser
  });

  if (action === 'reopen') {
    await db.createOfficeNotification({
      complaintId: updated.id,
      shardId: updated.shardId,
      officeName: updated.routedOffice?.name || 'Area Municipal Office',
      officeEmail: updated.routedOffice?.email || '',
      city: updated.city,
      state: updated.state,
      ward: updated.ward,
      issueTitle: `[REOPENED] ${updated.issueTitle}`,
      category: updated.category,
      severity: updated.severity,
      distanceMeters: 0,
      bearing: '',
      channel: 'in_app'
    });
  }

  await db.logAudit({
    organizationId: updated.organizationId || 'org_gov_default',
    actorId: req.user.id,
    actorRole: req.user.role,
    action: action === 'confirm' ? 'CITIZEN_CONFIRMED_RESOLVED' : 'CITIZEN_REOPENED_ISSUE',
    entityType: 'complaint',
    entityId: updated.id,
    details: { reason: action === 'reopen' ? reason.trim() : null }
  });

  await appendBlock(db, {
    shardId: updated.shardId || 'shard_west',
    complaintId: updated.id,
    eventType: action === 'confirm' ? 'RESOLVED' : 'REOPENED',
    actorRole: 'CITIZEN',
    data: {
      status: updated.status,
      action
    }
  });

  invalidateCache(['/api/complaints', '/api/stats']);
  res.json(updated);
});

export default router;
