import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { DATA_DIR, DEMO_MODE, IS_STAGING } from '../config/env.js';
import { db } from '../db/index.js';
import { cacheMiddleware } from '../middleware/systemDesign.js';
import { REGIONAL_SHARDS, REGION_PRESETS, findNearestOffice, loadGovernmentOffices } from '../services/shardingService.js';
import { processEvidenceImage } from '../services/imageProcessor.js';
import { uploadBuffer } from '../services/storageService.js';
import { analyzeCivicEvidence, verifyRepairPhoto, translateBatch } from '../services/aiTriageService.js';
import { authenticateToken } from '../middleware/auth.js';
import { verifyShardChain, verifyAllChains, getComplaintProof } from '../services/blockchainService.js';

const router = Router();
const aiRateBuckets = new Map();

function aiQuotaMiddleware(req, res, next) {
  const key = req.user?.id || req.ip || 'anon';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 25;
  const timestamps = (aiRateBuckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    return res.status(429).json({ error: 'AI vision quota exceeded. Please try again in a few minutes.' });
  }
  timestamps.push(now);
  aiRateBuckets.set(key, timestamps);
  next();
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB cap
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
    }
    cb(null, true);
  }
});

router.get('/health', async (req, res) => {
  try {
    const database = await db.getDatabaseInfo();
    res.json({
      status: 'ok',
      time: new Date().toISOString(),
      service: 'CivicPulse API',
      demoMode: DEMO_MODE,
      staging: IS_STAGING,
      database
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

router.get('/organizations', async (req, res) => {
  const organizations = await db.getOrganizations();
  res.json({ organizations });
});

router.get('/regions', (req, res) => {
  res.json({
    shards: Object.values(REGIONAL_SHARDS),
    presets: REGION_PRESETS
  });
});

router.get('/offices', cacheMiddleware(60), (req, res) => {
  const { shardId, lat, lng, department } = req.query;
  const offices = loadGovernmentOffices();
  const filtered = shardId && shardId !== 'All' ? offices.filter(o => o.shardId === shardId) : offices;
  const nearest =
    lat && lng
      ? findNearestOffice(offices, { latitude: lat, longitude: lng, department, shardId })
      : null;
  res.json({ offices: filtered, nearest });
});

router.get('/reverse-geocode', cacheMiddleware(300), async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const zoom = Math.min(Math.max(Number(req.query.zoom) || 18, 3), 18);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return res.status(400).json({ error: 'Valid lat and lon are required' });
  }
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=${zoom}&addressdetails=1`,
      { headers: { 'User-Agent': 'CivicPulse/1.0 (https://civicpulse-production.up.railway.app)' } }
    );
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Geocoding upstream unavailable' });
    }
    const data = await response.json();
    return res.json(data);
  } catch (err) {
    return res.status(502).json({ error: 'Reverse geocoding failed', message: err.message });
  }
});

router.get('/issues', cacheMiddleware(300), (req, res) => {
  try {
    const issuesPath = path.join(DATA_DIR, 'civicIssues.json');
    const issues = JSON.parse(fs.readFileSync(issuesPath, 'utf-8'));
    res.json(issues);
  } catch {
    res.status(500).json({ error: 'Failed to read civic issues catalog' });
  }
});

router.post('/upload', authenticateToken, aiQuotaMiddleware, async (req, res) => {
  if (req.body && req.body.base64Image) {
    try {
      const { base64Image, filename } = req.body;
      const matches = base64Image.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      if (!matches) {
        return res.status(400).json({ error: 'Invalid base64 image format (JPEG, PNG, or WebP required)' });
      }
      const rawBuffer = Buffer.from(matches[2], 'base64');
      if (rawBuffer.length > 10 * 1024 * 1024) {
        return res.status(400).json({ error: 'Image exceeds 10 MB size limit' });
      }

      const isAfterProof = req.body.isAfterProof === true || req.body.isAfterProof === 'true';
      const triage = isAfterProof
        ? await verifyRepairPhoto({
            imageBuffer: rawBuffer,
            mimeType: `image/${matches[1].split('/')[1]}`,
            issueTitle: req.body.issueTitle || '',
            category: req.body.category || ''
          })
        : await analyzeCivicEvidence({
            imageBuffer: rawBuffer,
            mimeType: `image/${matches[1].split('/')[1]}`,
            issueId: req.body.issueId || '',
            issueTitle: req.body.issueTitle || '',
            category: req.body.category || ''
          });
      if (triage.isValidCivicPhoto === false || triage.matchesReportedIssue === false) {
        return res.status(400).json({ error: triage.rejectionReason || 'Uploaded image failed civic evidence check.' });
      }

      const processed = await processEvidenceImage(rawBuffer, {
        format: 'webp',
        quality: 80,
        maxDimension: 1600,
        redactionBoxes: triage.redactionBoxes
      });
      const baseName = filename ? path.basename(filename, path.extname(filename)) : `geotag-${Date.now()}-${Math.round(Math.random() * 1e5)}`;
      const stored = await uploadBuffer(processed.buffer, {
        filename: `${baseName}.${processed.ext}`,
        contentType: processed.contentType
      });

      return res.json({
        ...stored,
        contentType: processed.contentType,
        sizeBytes: processed.buffer.length,
        redactedCount: processed.redactedCount,
        mediaHash: processed.mediaHash,
        aiMetadata: triage
      });
    } catch (e) {
      return res.status(500).json({ error: 'Failed to process base64 image: ' + e.message });
    }
  }

  upload.single('image')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No image file uploaded' });
    try {
      const isAfterProof = req.body?.isAfterProof === true || req.body?.isAfterProof === 'true';
      const triage = isAfterProof
        ? await verifyRepairPhoto({
            imageBuffer: req.file.buffer,
            mimeType: req.file.mimetype,
            issueTitle: req.body?.issueTitle || '',
            category: req.body?.category || ''
          })
        : await analyzeCivicEvidence({
            imageBuffer: req.file.buffer,
            mimeType: req.file.mimetype,
            issueId: req.body?.issueId || '',
            issueTitle: req.body?.issueTitle || '',
            category: req.body?.category || ''
          });
      if (triage.isValidCivicPhoto === false || triage.matchesReportedIssue === false) {
        return res.status(400).json({ error: triage.rejectionReason || 'Uploaded image failed civic evidence check.' });
      }

      const processed = await processEvidenceImage(req.file.buffer, {
        format: 'webp',
        quality: 80,
        maxDimension: 1600,
        redactionBoxes: triage.redactionBoxes
      });
      const baseName = `geotag-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
      const stored = await uploadBuffer(processed.buffer, {
        filename: `${baseName}.${processed.ext}`,
        contentType: processed.contentType
      });

      return res.json({
        ...stored,
        contentType: processed.contentType,
        sizeBytes: processed.buffer.length,
        redactedCount: processed.redactedCount,
        mediaHash: processed.mediaHash,
        aiMetadata: triage
      });
    } catch (e) {
      return res.status(500).json({ error: 'Failed to process uploaded image: ' + e.message });
    }
  });
});

router.post('/ai/detect', authenticateToken, aiQuotaMiddleware, async (req, res) => {
  const { base64Image, issueId = '', issueTitle = '', category = '', description = '' } = req.body || {};
  if (!base64Image || typeof base64Image !== 'string') {
    return res.status(400).json({ error: 'base64Image is required' });
  }
  const matches = base64Image.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!matches) {
    return res.status(400).json({ error: 'Invalid base64 image format (JPEG, PNG, or WebP required)' });
  }
  const rawBuffer = Buffer.from(matches[2], 'base64');
  if (rawBuffer.length > 10 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image exceeds 10 MB size limit' });
  }
  const triage = await analyzeCivicEvidence({
    imageBuffer: rawBuffer,
    mimeType: `image/${matches[1].split('/')[1]}`,
    issueId,
    issueTitle,
    category,
    description
  });
  return res.json(triage);
});

router.post('/ai/verify-repair', authenticateToken, aiQuotaMiddleware, async (req, res) => {
  const { base64Image, issueTitle = '', category = '' } = req.body || {};
  if (!base64Image || typeof base64Image !== 'string') {
    return res.status(400).json({ error: 'base64Image is required' });
  }
  const matches = base64Image.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!matches) {
    return res.status(400).json({ error: 'Invalid base64 image format (JPEG, PNG, or WebP required)' });
  }
  const rawBuffer = Buffer.from(matches[2], 'base64');
  if (rawBuffer.length > 10 * 1024 * 1024) {
    return res.status(400).json({ error: 'Image exceeds 10 MB size limit' });
  }
  const result = await verifyRepairPhoto({
    imageBuffer: rawBuffer,
    mimeType: `image/${matches[1].split('/')[1]}`,
    issueTitle,
    category
  });
  return res.json(result);
});

router.get('/public/verify-chain', async (req, res) => {
  const shardId = typeof req.query.shard === 'string' && req.query.shard.trim() ? req.query.shard.trim() : null;
  if (shardId) {
    const shardRes = await verifyShardChain(db, shardId);
    return res.json({
      valid: shardRes.valid,
      totalBlocks: shardRes.totalBlocks,
      shards: [shardRes],
      ...(shardRes.brokenAt !== undefined ? { brokenAt: { shardId, blockIndex: shardRes.brokenAt }, reason: shardRes.reason } : {})
    });
  }
  const result = await verifyAllChains(db);
  return res.json(result);
});

router.get('/public/track/:id/proof', async (req, res) => {
  const proof = await getComplaintProof(db, req.params.id);
  if (!proof) return res.status(404).json({ error: 'Ticket not found' });
  return res.json(proof);
});

router.get('/public/ledger', async (req, res) => {
  const shardId = typeof req.query.shard === 'string' && req.query.shard.trim() ? req.query.shard.trim() : undefined;
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 50), 100);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const blocks = await db.getLedgerBlocks({ shardId, limit, offset, order: 'DESC' });
  return res.json({
    blocks: blocks.map(b => {
      let payloadData = {};
      try {
        payloadData = JSON.parse(b.payloadSnapshot);
      } catch {
        payloadData = {};
      }
      return { ...b, payloadData };
    }),
    limit,
    offset
  });
});

router.get('/public/scorecard', cacheMiddleware(30), async (req, res) => {
  const { shardId } = req.query;
  const complaints = await db.getComplaints({ shardId, limit: 1000 });
  const total = complaints.length;
  const resolved = complaints.filter(c => c.status === 'Resolved').length;
  const wardMap = new Map();
  const catMap = new Map();
  for (const c of complaints) {
    const ward = c.ward || 'Central Zone';
    const w = wardMap.get(ward) || { name: ward, total: 0, resolved: 0 };
    w.total += 1;
    if (c.status === 'Resolved') w.resolved += 1;
    wardMap.set(ward, w);

    const cat = c.category || 'General Municipal';
    const ct = catMap.get(cat) || { name: cat, total: 0, resolved: 0 };
    ct.total += 1;
    if (c.status === 'Resolved') ct.resolved += 1;
    catMap.set(cat, ct);
  }
  res.json({
    total,
    resolved,
    resolutionRatePct: total > 0 ? Math.round((resolved / total) * 100) : 0,
    topWards: Array.from(wardMap.values()).sort((a, b) => b.total - a.total).slice(0, 8),
    topCategories: Array.from(catMap.values()).sort((a, b) => b.total - a.total).slice(0, 8),
    generatedAt: new Date().toISOString()
  });
});

router.get('/stats', cacheMiddleware(15), async (req, res) => {
  const { shardId } = req.query;
  res.json(await db.getStats({ shardId }));
});

// Zero-Login Public Grievance Tracker (strictly strips citizen phone/email/name PII)
router.get('/public/track/:id', async (req, res) => {
  const c = await db.getComplaintById(req.params.id);
  if (!c) return res.status(404).json({ error: 'Ticket not found' });

  res.json({
    id: c.id,
    issueTitle: c.issueTitle,
    category: c.category,
    department: c.department,
    severity: c.severity,
    status: c.status,
    escalationLevel: c.escalationLevel || 0,
    slaDueAt: c.slaDueAt || null,
    verificationDueAt: c.verificationDueAt || null,
    ward: c.ward,
    city: c.city,
    state: c.state,
    address: c.address,
    latitude: c.latitude,
    longitude: c.longitude,
    supporterCount: c.supporterCount || 1,
    imageUrl: c.imageUrl,
    routedOffice: c.routedOffice
      ? { name: c.routedOffice.name, distanceMeters: c.routedOffice.distanceMeters }
      : null,
    resolutionProof: c.resolutionProof
      ? {
          resolvedImageUrl: c.resolutionProof.resolvedImageUrl,
          resolvedAt: c.resolutionProof.resolvedAt,
          resolutionDistanceMeters: c.resolutionProof.resolutionDistanceMeters,
          notes: c.resolutionProof.notes
        }
      : null,
    timeline: c.timeline,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt
  });
});

router.post('/translate', aiQuotaMiddleware, async (req, res) => {
  try {
    const { texts = [], targetLang = 'en', targetLangName = 'English' } = req.body || {};
    const result = await translateBatch({ texts, targetLang, targetLangName });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Translation failed', translations: {} });
  }
});

export default router;
