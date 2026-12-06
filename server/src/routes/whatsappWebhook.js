import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import {
  WHATSAPP_VERIFY_TOKEN,
  WHATSAPP_APP_SECRET,
  PUBLIC_APP_URL,
  UPLOADS_DIR
} from '../config/env.js';
import { db } from '../db/index.js';
import { invalidateCache } from '../middleware/systemDesign.js';
import { analyzeCivicEvidence } from '../services/aiTriageService.js';
import { resolveCanonicalIssue, getDepartmentForCategory } from '../services/issueCatalogueService.js';
import { appendBlock } from '../services/blockchainService.js';
import { resolveShard, findNearestOffice, haversineKm, loadGovernmentOffices } from '../services/shardingService.js';
import { sendWhatsappReply } from '../services/notificationService.js';

function loadWhatsappImageBuffer(imageUrl) {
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

function verifyWhatsAppSignature(req) {
  if (!WHATSAPP_APP_SECRET) return true;
  const sigHeader = req.headers['x-hub-signature-256'];
  if (!sigHeader || !req.rawBody) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', WHATSAPP_APP_SECRET).update(req.rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sigHeader), Buffer.from(expected));
  } catch {
    return false;
  }
}

// Meta WhatsApp Webhook Verification
router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.status(403).json({ error: 'Invalid WhatsApp webhook verify token' });
});

// Meta WhatsApp Webhook Ingestion (supports photo + location pin in either order)
router.post('/', async (req, res) => {
  if (!verifyWhatsAppSignature(req)) {
    return res.status(401).json({ error: 'Invalid X-Hub-Signature-256' });
  }

  const entry = req.body?.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value;
  const msg = value?.messages?.[0];

  if (!msg || !msg.from) {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const senderPhone = String(msg.from).replace(/\D/g, '');
  let patch = {};

  if (msg.type === 'image') {
    const caption = msg.image?.caption || msg.caption || '';
    const imageUrl = msg.image?.url || `https://whatsapp-media.local/${msg.image?.id || Date.now()}.webp`;
    patch = { imageUrl, ...(caption ? { issueTitle: caption } : {}) };
  } else if (msg.type === 'location') {
    const loc = msg.location || {};
    patch = {
      latitude: Number(loc.latitude),
      longitude: Number(loc.longitude),
      address: loc.address || loc.name || `${loc.latitude}, ${loc.longitude}`
    };
  } else if (msg.type === 'text') {
    const bodyText = msg.text?.body || '';
    if (bodyText.trim().length >= 3) {
      patch = { issueTitle: bodyText.trim().slice(0, 150) };
    }
  }

  const session = await db.upsertWhatsappSession(senderPhone, patch);

  if (!session?.image_url) {
    const reply = await sendWhatsappReply(senderPhone, 'Location received! Please send a photo of the civic issue to register your grievance.');
    return res.status(200).json({ ok: true, stage: 'awaiting_photo', reply });
  }

  if (session.latitude == null || session.longitude == null) {
    const reply = await sendWhatsappReply(senderPhone, 'Photo received! Now please share your WhatsApp Location Pin for the issue site.');
    return res.status(200).json({ ok: true, stage: 'awaiting_location', reply });
  }

  // Both photo & location pin available -> run AI triage + 50m dedup + create or upvote
  const citizen = await db.findOrCreateWhatsappUser(senderPhone);
  const latNum = Number(session.latitude);
  const lngNum = Number(session.longitude);
  const issueTitle = session.issue_title || 'Civic Issue Reported via WhatsApp';
  const resolvedShard = resolveShard({ latitude: latNum, longitude: lngNum, address: session.address });
  const canonical = resolveCanonicalIssue({ issueTitle });

  const aiMetadata = await analyzeCivicEvidence({
    imageBuffer: loadWhatsappImageBuffer(session.image_url),
    issueId: canonical.canonicalIssueId || '',
    issueTitle,
    category: canonical.canonicalCategory || '',
    description: 'Submitted via WhatsApp Business Bot',
    severity: 'Medium'
  });

  const resolvedCategory =
    canonical.canonicalCategory ||
    aiMetadata.predictedCategory ||
    (aiMetadata.suggestedCategory && aiMetadata.suggestedCategory !== 'General Municipal' ? aiMetadata.suggestedCategory : '') ||
    'General Municipal';
  const resolvedDepartment =
    canonical.canonicalDepartment ||
    getDepartmentForCategory(resolvedCategory) ||
    'Central Municipal Administration';

  // 50m duplicate check -> upvote existing ticket if found
  const nearby = (await db.getComplaints({ shardId: resolvedShard, limit: 50 })).find(c => {
    if (c.status === 'Resolved' || c.status === 'Rejected') return false;
    return haversineKm(latNum, lngNum, Number(c.latitude), Number(c.longitude)) <= 0.05;
  });

  if (nearby && nearby.userId !== citizen.id) {
    const supRes = await db.addComplaintSupporter({
      complaintId: nearby.id,
      userId: citizen.id,
      userName: citizen.name,
      evidenceImageUrl: session.image_url,
      comment: 'Confirmed via WhatsApp Bot'
    });
    await db.deleteWhatsappSession(senderPhone);
    invalidateCache(['/api/complaints', '/api/stats']);

    const trackUrl = `${PUBLIC_APP_URL}/?track=${encodeURIComponent(nearby.id)}`;
    const reply = await sendWhatsappReply(
      senderPhone,
      `Nearby ticket ${nearby.id} already exists and was upvoted (#${supRes.complaint?.supporterCount || nearby.supporterCount}). Track live: ${trackUrl}`
    );
    return res.status(200).json({ ok: true, action: 'upvoted', complaintId: nearby.id, trackUrl, reply });
  }

  const offices = loadGovernmentOffices();
  const nearestOffice = findNearestOffice(offices, {
    latitude: latNum,
    longitude: lngNum,
    department: resolvedDepartment,
    shardId: resolvedShard
  });

  const complaint = await db.createComplaint({
    userId: citizen.id,
    userName: citizen.name,
    userEmail: citizen.email,
    userPhone: citizen.phone,
    issueId: canonical.canonicalIssueId || 'wa-intake',
    issueTitle,
    category: resolvedCategory,
    department: resolvedDepartment || nearestOffice?.departments?.[0] || 'Central Municipal Administration',
    severity: aiMetadata.suggestedSeverity || 'Medium',
    description: 'Submitted via zero-download WhatsApp Business Bot',
    latitude: latNum,
    longitude: lngNum,
    address: session.address || `${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`,
    ward: 'WhatsApp Intake',
    state: nearestOffice?.state || '',
    city: nearestOffice?.city || '',
    shardId: resolvedShard,
    routedOffice: nearestOffice ? { ...nearestOffice, alertSentAt: new Date().toISOString() } : null,
    aiMetadata,
    imageUrl: session.image_url,
    geotagVerified: true
  });

  await appendBlock(db, {
    shardId: resolvedShard,
    complaintId: complaint.id,
    eventType: 'CREATED',
    actorRole: 'CITIZEN',
    data: {
      status: complaint.status,
      category: complaint.category,
      h3_index: complaint.routedOffice?.complaintH3Res7 || null,
      lat: complaint.latitude,
      lng: complaint.longitude,
      mediaHash: null
    }
  });

  await db.createOfficeNotification({
    complaintId: complaint.id,
    shardId: resolvedShard,
    officeId: nearestOffice?.officeId || '',
    officeName: nearestOffice?.name || 'Area Municipal Office',
    officeEmail: nearestOffice?.email || '',
    city: complaint.city,
    state: complaint.state,
    ward: complaint.ward,
    issueTitle: complaint.issueTitle,
    category: complaint.category,
    severity: complaint.severity,
    distanceMeters: nearestOffice?.distanceMeters || 0,
    bearing: nearestOffice?.bearingFromOffice || '',
    channel: 'in_app'
  });

  await db.deleteWhatsappSession(senderPhone);
  invalidateCache(['/api/complaints', '/api/stats']);

  const trackUrl = `${PUBLIC_APP_URL}/?track=${encodeURIComponent(complaint.id)}`;
  const reply = await sendWhatsappReply(
    senderPhone,
    `Grievance registered! Ticket ID: ${complaint.id}. Routed to: ${nearestOffice?.name || 'Municipal Office'}. Track status (no login needed): ${trackUrl}`
  );
  return res.status(200).json({ ok: true, action: 'created', complaintId: complaint.id, trackUrl, reply });
});

export default router;
