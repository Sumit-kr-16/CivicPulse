import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEST_DB_PATH = path.resolve(__dirname, '../data/test-recognition.db');
const WA_SECRET = 'test_recog_wa_secret_2026';

process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = TEST_DB_PATH;
process.env.WHATSAPP_APP_SECRET = WA_SECRET;

for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(TEST_DB_PATH + suffix)) {
    fs.unlinkSync(TEST_DB_PATH + suffix);
  }
}

const { initApp } = await import('../index.js');
const { db } = await import('../src/db/index.js');
const { UPLOADS_DIR } = await import('../src/config/env.js');
const { analyzeCivicEvidence, reconcileRecognitionResults } = await import('../src/services/aiTriageService.js');
const { YOLO_CLASS_MAPPING } = await import('../src/services/yoloTriageService.js');
const { resolveCanonicalIssue, normalizeDepartmentName, getCanonicalCategories } = await import('../src/services/issueCatalogueService.js');
const { findNearestOffice, loadGovernmentOffices } = await import('../src/services/shardingService.js');

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const DUMMY_BUF = Buffer.from(TINY_PNG.split(',')[1], 'base64');

let app;
let citizenToken;

function signWaPayload(bodyObj) {
  const raw = JSON.stringify(bodyObj);
  const sig = 'sha256=' + crypto.createHmac('sha256', WA_SECRET).update(raw).digest('hex');
  return { raw, sig };
}

describe('CivicPulse Recognition Architecture & Backend Consistency Regression Suite', () => {
  beforeAll(async () => {
    app = await initApp();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });
    citizenToken = loginRes.body.token;
  });

  afterAll(async () => {
    await db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(TEST_DB_PATH + suffix)) {
        fs.unlinkSync(TEST_DB_PATH + suffix);
      }
    }
  });

  it('1. Garbage correctly identified when a background pothole is present', async () => {
    const res = await analyzeCivicEvidence(
      {
        imageBuffer: DUMMY_BUF,
        issueId: 'sw-001',
        issueTitle: 'Garbage Dump Uncleared for Over 48 Hours',
        category: 'Solid Waste & Sanitation'
      },
      {
        canUseGemini: true,
        detectWithYolo: async () => ({
          ok: true,
          detections: [{ className: 'Pothole Issues', confidence: 0.78, sourceModel: 'civic_merged_best.pt', bbox: [10, 10, 50, 50] }]
        }),
        runGemini: async () => ({
          isValidCivicPhoto: true,
          matchesReportedIssue: true,
          whatIsInPhoto: 'Large pile of uncollected garbage bags beside a road.',
          suggestedCategory: 'Solid Waste & Sanitation',
          suggestedSeverity: 'High',
          confidence: 0.91,
          redactionBoxes: []
        })
      }
    );

    expect(res.isValidCivicPhoto).toBe(true);
    expect(res.matchesReportedIssue).toBe(true);
    expect(res.predictedCategory).toBe('Solid Waste & Sanitation');
    expect(res.suggestedCategory).toBe('Solid Waste & Sanitation');
    expect(res.verificationStatus).toBe('DISAGREEMENT');
    expect(res.detectionEvidence.yolo.topDetection.className).toBe('Pothole Issues');
    expect(res.detectionEvidence.gemini.hasBoundingBoxes).toBe(false);
  });

  it('2. Drainage correctly identified when unrelated road damage is present', async () => {
    const res = await analyzeCivicEvidence(
      {
        imageBuffer: DUMMY_BUF,
        issueId: 'wt-001',
        issueTitle: 'Underground Sewer Line Overflowing on Street',
        category: 'Water Supply & Sewerage'
      },
      {
        canUseGemini: true,
        detectWithYolo: async () => ({
          ok: true,
          detections: [{ className: 'Damaged Road issues', confidence: 0.66, sourceModel: 'civic_10cls_best.pt', bbox: [0, 0, 40, 40] }]
        }),
        runGemini: async () => ({
          isValidCivicPhoto: true,
          matchesReportedIssue: true,
          whatIsInPhoto: 'Sewage water overflowing from an underground drain onto asphalt.',
          suggestedCategory: 'Water Supply & Sewerage',
          suggestedSeverity: 'Critical Crisis',
          confidence: 0.89,
          redactionBoxes: []
        })
      }
    );

    expect(res.matchesReportedIssue).toBe(true);
    expect(res.predictedCategory).toBe('Water Supply & Sewerage');
    expect(res.suggestedCategory).toBe('Water Supply & Sewerage');
    expect(res.verificationStatus).toBe('DISAGREEMENT');
  });

  it('3. Valid issue is NOT rejected because YOLO does not support that category', async () => {
    const res = await analyzeCivicEvidence(
      {
        imageBuffer: DUMMY_BUF,
        issueId: 'an-001',
        issueTitle: 'Pack of Aggressive Stray Dogs Chasing Pedestrians',
        category: 'Stray Animal Control'
      },
      {
        canUseGemini: true,
        detectWithYolo: async () => ({
          ok: true,
          detections: [{ className: 'Pothole Issues', confidence: 0.55, sourceModel: 'civic_merged_best.pt', bbox: [5, 5, 25, 25] }]
        }),
        runGemini: async () => {
          throw new Error('Gemini API timeout');
        }
      }
    );

    expect(res.isValidCivicPhoto).toBe(true);
    expect(res.matchesReportedIssue).toBeNull();
    expect(res.verificationStatus).toBe('UNCERTAIN');
    expect(res.detectionEvidence.yolo.supportedByYolo).toBe(false);
    expect(res.uncertaintyReason).toContain('does not support category');
  });

  it('4. Gemini unavailable or timed out falls back explicitly without inventing certainty for unsupported issues', async () => {
    const res = await analyzeCivicEvidence(
      {
        imageBuffer: DUMMY_BUF,
        issueId: 'wb-002',
        issueTitle: 'Raw Untreated Sewage Inflow into Natural Water Body',
        category: 'Water Bodies & Conservation'
      },
      {
        canUseGemini: true,
        detectWithYolo: async () => ({ ok: true, detections: [] }),
        runGemini: async () => {
          throw new Error('AbortError: signal timed out');
        }
      }
    );

    expect(res.verificationStatus).toBe('UNCERTAIN');
    expect(res.verificationUnavailable).toBe(true);
    expect(res.confidence).toBeNull();
    expect(res.matchesReportedIssue).toBeNull();
  });

  it('5. YOLO unavailable or timed out uses Gemini scene classification without fake bounding boxes', async () => {
    const res = await analyzeCivicEvidence(
      {
        imageBuffer: DUMMY_BUF,
        issueId: 'lt-001',
        issueTitle: 'Streetlight Not Functioning at Night',
        category: 'Street Lighting & Electrical'
      },
      {
        canUseGemini: true,
        detectWithYolo: async () => null,
        runGemini: async () => ({
          isValidCivicPhoto: true,
          matchesReportedIssue: true,
          whatIsInPhoto: 'Unlit streetlight pole on a dark residential street.',
          suggestedCategory: 'Street Lighting & Electrical',
          suggestedSeverity: 'Medium',
          confidence: 0.87,
          redactionBoxes: []
        })
      }
    );

    expect(res.recognitionProvider).toBe('gemini-vision');
    expect(res.verificationStatus).toBe('VERIFIED_MATCH');
    expect(res.predictedCategory).toBe('Street Lighting & Electrical');
    expect(res.detectionEvidence.gemini.hasBoundingBoxes).toBe(false);
    expect(res.detections).toEqual([]);
  });

  it('6. Both models disagree -> preserves both raw outputs and flags DISAGREEMENT', () => {
    const res = reconcileRecognitionResults({
      issueId: 'rd-001',
      issueTitle: 'Pothole on Main Arterial Road',
      category: 'Roads & Footpaths',
      yoloRes: {
        detections: [{ className: 'Littering/Garbage on Public Places', confidence: 0.61, sourceModel: 'civic_10cls_best.pt', bbox: [1, 1, 20, 20] }]
      },
      geminiResult: {
        isValidCivicPhoto: true,
        matchesReportedIssue: true,
        whatIsInPhoto: 'Deep asphalt pothole on main road.',
        suggestedCategory: 'Roads & Footpaths',
        suggestedSeverity: 'High',
        confidence: 0.93
      },
      canUseGemini: true,
      hasImageBytes: true
    });

    expect(res.verificationStatus).toBe('DISAGREEMENT');
    expect(res.predictedCategory).toBe('Roads & Footpaths');
    expect(res.detectionEvidence.yolo.topDetection.className).toBe('Littering/Garbage on Public Places');
    expect(res.detectionEvidence.gemini.suggestedCategory).toBe('Roads & Footpaths');
  });

  it('7. Both models agree -> returns VERIFIED_MATCH and canonical issue ID', () => {
    const res = reconcileRecognitionResults({
      issueId: 'rd-001',
      issueTitle: 'Pothole on Main Arterial Road',
      category: 'Roads & Footpaths',
      yoloRes: {
        detections: [{ className: 'Pothole Issues', confidence: 0.88, sourceModel: 'civic_merged_best.pt', bbox: [10, 10, 80, 80] }]
      },
      geminiResult: {
        isValidCivicPhoto: true,
        matchesReportedIssue: true,
        whatIsInPhoto: 'Pothole in asphalt road.',
        suggestedCategory: 'Roads & Footpaths',
        suggestedSeverity: 'High',
        confidence: 0.95
      },
      canUseGemini: true,
      hasImageBytes: true
    });

    expect(res.verificationStatus).toBe('VERIFIED_MATCH');
    expect(res.reportedIssueId).toBe('rd-001');
    expect(res.predictedIssueId).toBe('rd-001');
    expect(res.predictedCategory).toBe('Roads & Footpaths');
    expect(res.recognitionProvider).toBe('yolo11s+gemini-vision');
  });

  it('8. Missing image bytes returns UNCERTAIN with null confidence', async () => {
    const res = await analyzeCivicEvidence({
      imageBuffer: null,
      issueId: 'rd-001',
      issueTitle: 'Pothole on Main Arterial Road',
      category: 'Roads & Footpaths'
    });

    expect(res.verificationStatus).toBe('UNCERTAIN');
    expect(res.confidence).toBeNull();
    expect(res.matchesReportedIssue).toBeNull();
    expect(res.uncertaintyReason).toContain('No image bytes');
  });

  it('9. Missing or invalid issue ID is flagged explicitly without inventing IDs', () => {
    const invalid = resolveCanonicalIssue({ issueId: 'nonexistent-999', issueTitle: 'Unknown Custom Issue' });
    expect(invalid.validIssueId).toBe(false);
    expect(invalid.canonicalIssueId).toBeNull();
    expect(invalid.issueIdError).toContain('nonexistent-999');

    const res = reconcileRecognitionResults({
      issueId: 'nonexistent-999',
      issueTitle: 'Unknown Custom Issue',
      category: 'Roads & Footpaths',
      hasImageBytes: true,
      canUseGemini: false
    });
    expect(res.reportedIssueId).toBeNull();
    expect(res.predictedIssueId).toBeNull();
  });

  it('10. Canonical YOLO class & department mappings are consistent with civicIssues.json', () => {
    const canonicalCats = getCanonicalCategories();
    for (const [cls, mapping] of Object.entries(YOLO_CLASS_MAPPING)) {
      expect(canonicalCats, `YOLO class "${cls}" category`).toContain(mapping.category);
    }
    expect(YOLO_CLASS_MAPPING['Open / Damaged Manhole'].category).toBe('Roads & Footpaths');
    expect(YOLO_CLASS_MAPPING['Vandalism Issues'].category).toBe('Parks, Gardens & Trees');
    expect(YOLO_CLASS_MAPPING['Dead Animal Pollution'].category).toBe('Solid Waste & Sanitation');

    expect(normalizeDepartmentName('Solid Waste Management Dept')).toBe('Sanitation & Waste Management Dept');

    const offices = loadGovernmentOffices();
    const matched = findNearestOffice(offices, {
      latitude: 21.195,
      longitude: 72.795,
      department: 'Sanitation & Waste Management Dept',
      shardId: 'shard_west'
    });
    expect(matched?.id).toBe('off-guj-surat-01');
  });

  it('11. Frontend upload flow passes issueId, issueTitle, category and /api/upload returns standardized fields', async () => {
    const modalSrc = fs.readFileSync(
      path.resolve(__dirname, '../../client/src/components/ReportIssueModal.jsx'),
      'utf-8'
    );
    expect(modalSrc).toContain('issueId: selectedIssue?.id');
    expect(modalSrc).toContain('issueTitle: selectedIssue?.title');

    const validPngBuf = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 120, g: 120, b: 120 } }
    }).png().toBuffer();
    const validPngDataUri = `data:image/png;base64,${validPngBuf.toString('base64')}`;

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });
    const uploadRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({
        base64Image: validPngDataUri,
        filename: 'test-upload-context.png',
        issueId: 'sw-001',
        issueTitle: 'Garbage Dump Uncleared for Over 48 Hours',
        category: 'Solid Waste & Sanitation'
      });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.aiMetadata).toHaveProperty('reportedIssueId', 'sw-001');
    expect(uploadRes.body.aiMetadata).toHaveProperty('verificationStatus');
    expect(uploadRes.body.aiMetadata).toHaveProperty('recognitionProvider');
    expect(uploadRes.body.aiMetadata).toHaveProperty('detectionEvidence');
  });

  it('12. WhatsApp complaint flow does NOT hardcode Roads & Footpaths for non-road issues', async () => {
    const phone = '919825077777';
    const step1 = {
      entry: [{
        changes: [{
          value: {
            messages: [{
              from: phone,
              type: 'image',
              image: { id: 'wa-img-lt-1', url: TINY_PNG, caption: 'Streetlight Not Functioning at Night' }
            }]
          }
        }]
      }]
    };
    const s1 = signWaPayload(step1);
    const r1 = await request(app)
      .post('/api/webhooks/whatsapp')
      .set('x-hub-signature-256', s1.sig)
      .set('Content-Type', 'application/json')
      .send(s1.raw);
    expect(r1.status).toBe(200);

    const step2 = {
      entry: [{
        changes: [{
          value: {
            messages: [{
              from: phone,
              type: 'location',
              location: { latitude: 21.1702, longitude: 72.8311, address: 'Adajan, Surat' }
            }]
          }
        }]
      }]
    };
    const s2 = signWaPayload(step2);
    const r2 = await request(app)
      .post('/api/webhooks/whatsapp')
      .set('x-hub-signature-256', s2.sig)
      .set('Content-Type', 'application/json')
      .send(s2.raw);

    expect(r2.status).toBe(200);
    const complaint = await db.getComplaintById(r2.body.complaintId);
    expect(complaint.issueId).toBe('lt-001');
    expect(complaint.category).toBe('Street Lighting & Electrical');
    expect(complaint.department).toBe('Electricity & Public Lighting Dept');
  });

  it('13. API complaint flow resolves canonical category and department from issueId', async () => {
    const createRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        issueId: 'sw-001',
        issueTitle: 'Garbage Dump Uncleared for Over 48 Hours',
        category: 'Roads & Footpaths', // intentionally wrong category to verify canonical override
        department: 'Solid Waste Management Dept', // legacy alias
        description: 'Testing canonical resolution in POST /api/complaints',
        latitude: 21.185,
        longitude: 72.815,
        address: 'Surat Test Ave',
        imageUrl: TINY_PNG,
        geotagVerified: true
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.category).toBe('Solid Waste & Sanitation');
    expect(createRes.body.department).toBe('Sanitation & Waste Management Dept');
    expect(createRes.body.aiMetadata.reportedIssueId).toBe('sw-001');
  });

  it('14. Graceful handling of temporary database timeout in GET /api/me/notifications', async () => {
    const origGetNotifs = db.getUserNotifications;
    db.getUserNotifications = async () => {
      throw new Error('Connection terminated due to connection timeout');
    };
    try {
      const res = await request(app)
        .get('/api/me/notifications')
        .set('Authorization', `Bearer ${citizenToken}`);
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('DB_UNAVAILABLE');
    } finally {
      db.getUserNotifications = origGetNotifs;
    }
  });

  it('15. Backend RBAC blocks Field Worker from Admin endpoints and scopes complaint list', async () => {
    const workerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'worker.west@civicpulse.gov', password: 'Worker@123' });
    expect(workerLogin.status).toBe(200);
    expect(workerLogin.body.user.role).toBe('field_worker');
    const workerToken = workerLogin.body.token;

    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(analyticsRes.status).toBe(403);

    const assignRes = await request(app)
      .post('/api/complaints/CP-2026-1001/assign')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ workerId: workerLogin.body.user.id });
    expect(assignRes.status).toBe(403);

    const statusRes = await request(app)
      .patch('/api/complaints/CP-2026-1001/status')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'Resolved' });
    expect(statusRes.status).toBe(403);

    const listRes = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(listRes.status).toBe(200);
    for (const c of listRes.body) {
      expect(c.assignedWorkerId).toBe(workerLogin.body.user.id);
    }
  });
});
