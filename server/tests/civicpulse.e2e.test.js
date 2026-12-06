import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEST_DB_PATH = path.resolve(__dirname, '../data/test-civicpulse.db');
const WA_SECRET = 'test_wa_secret_2026';

// Must be set before importing server modules
process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = TEST_DB_PATH;
process.env.WHATSAPP_APP_SECRET = WA_SECRET;

// Remove any leftover test DB before sqliteDriver opens the file handle
for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(TEST_DB_PATH + suffix)) {
    fs.unlinkSync(TEST_DB_PATH + suffix);
  }
}

const { initApp } = await import('../index.js');
const { db } = await import('../src/db/index.js');
const { runSlaSweepOnce } = await import('../src/jobs/slaWorker.js');
const { UPLOADS_DIR } = await import('../src/config/env.js');

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let app;
const uploadedTestFiles = [];

function signWaPayload(bodyObj) {
  const raw = JSON.stringify(bodyObj);
  const sig = 'sha256=' + crypto.createHmac('sha256', WA_SECRET).update(raw).digest('hex');
  return { raw, sig };
}

describe('CivicPulse End-to-End Backend Verification (Isolated SQLite)', () => {
  beforeAll(async () => {
    app = await initApp();
  });

  afterAll(async () => {
    await db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(TEST_DB_PATH + suffix)) {
        fs.unlinkSync(TEST_DB_PATH + suffix);
      }
    }
    for (const fname of uploadedTestFiles) {
      const fpath = path.join(UPLOADS_DIR, fname);
      if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
    }
  });

  it('1. Auth, Refresh Rotation, Logout Revocation, RBAC & Multi-Tenancy', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.database.engine).toBe('sqlite (local fallback)');
    expect(healthRes.body.demoMode).toBe(true);

    const orgsRes = await request(app).get('/api/organizations');
    expect(orgsRes.status).toBe(200);
    expect(orgsRes.body.organizations.map(o => o.id)).toContain('org_gov_default');

    // Open registration blocked in DEMO_MODE=true
    const regBlocked = await request(app).post('/api/auth/register').send({ email: 'new@test.com' });
    expect(regBlocked.status).toBe(403);

    // Citizen login + HttpOnly refresh cookie
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();

    const refreshRes = await agent.post('/api/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.token).toBeTruthy();

    // RBAC 403 for citizen on admin endpoint
    const rbacRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${refreshRes.body.token}`);
    expect(rbacRes.status).toBe(403);

    // Logout revokes refresh token
    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);
    const refreshAfterLogout = await agent.post('/api/auth/refresh');
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('2. AI Heuristic Triage, WebP/EXIF Strip & Crowd-Upvote Deduplication', async () => {
    const jpgWithExif = await sharp({
      create: { width: 120, height: 80, channels: 3, background: { r: 200, g: 50, b: 50 } }
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Make: 'TestCam' } } })
      .toBuffer();

    const rajesh = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });

    const upRes = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${rajesh.body.token}`)
      .send({
        base64Image: 'data:image/jpeg;base64,' + jpgWithExif.toString('base64'),
        filename: 'vitest-pothole.jpg',
        issueTitle: 'Deep Pothole on Main Road',
        category: 'Roads & Footpaths'
      });
    expect(upRes.status).toBe(200);
    expect(upRes.body.contentType).toBe('image/webp');
    expect(upRes.body.aiMetadata.engine).toBe('local-heuristic');
    uploadedTestFiles.push(upRes.body.filename);

    const aarav = await request(app)
      .post('/api/auth/oauth/google')
      .send({ email: 'aarav.mehta@gmail.com', password: 'Google@123' });

    const payload = {
      issueId: 'vitest-dup-1',
      issueTitle: 'Deep Pothole on Main Road',
      category: 'Roads & Footpaths',
      department: 'Roads & Infrastructure Dept',
      severity: 'Low',
      description: 'Vitest crowd upvote check',
      latitude: 21.1702,
      longitude: 72.8311,
      address: 'Adajan, Surat, Gujarat',
      ward: 'Ward 1 - Central Market',
      state: 'Gujarat',
      city: 'Surat',
      shardId: 'shard_west',
      imageUrl: upRes.body.url,
      aiMetadata: upRes.body.aiMetadata
    };

    const created = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${aarav.body.token}`)
      .send(payload);
    expect(created.status).toBe(201);
    const cid = created.body.id;

    // 50m duplicate returns 409 + matchingComplaint
    const dup = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${rajesh.body.token}`)
      .send(payload);
    expect(dup.status).toBe(409);
    expect(dup.body.duplicateDetected).toBe(true);
    expect(dup.body.matchingComplaint.id).toBe(cid);

    // Self-upvote blocked (400)
    const selfUp = await request(app)
      .post(`/api/complaints/${cid}/support`)
      .set('Authorization', `Bearer ${aarav.body.token}`)
      .send({ comment: 'Self' });
    expect(selfUp.status).toBe(400);

    // Second citizen upvote succeeds & boosts priority Low -> Medium
    const sup = await request(app)
      .post(`/api/complaints/${cid}/support`)
      .set('Authorization', `Bearer ${rajesh.body.token}`)
      .send({ comment: 'Confirmed on site' });
    expect(sup.status).toBe(200);
    expect(sup.body.supporterCount).toBe(2);
    expect(sup.body.severity).toBe('Medium');

    // Repeat vote blocked (409)
    const repeatSup = await request(app)
      .post(`/api/complaints/${cid}/support`)
      .set('Authorization', `Bearer ${rajesh.body.token}`)
      .send({ comment: 'Again' });
    expect(repeatSup.status).toBe(409);
  });

  it('3. Field Worker <=50m Geofencing & 48h Citizen Verification Loop', async () => {
    const adm = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@civicpulse.gov', password: 'Admin@123' });
    const wrk = await request(app)
      .post('/api/auth/login')
      .send({ email: 'worker.west@civicpulse.gov', password: 'Worker@123' });
    const cit = await request(app)
      .post('/api/auth/oauth/digilocker')
      .send({ digilockerId: 'DL-9820012345', pin: 'Digi@123' });

    const created = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${cit.body.token}`)
      .send({
        issueId: 'vitest-geo-1',
        issueTitle: 'Broken Streetlight Pole',
        category: 'Street Lighting & Electrical',
        department: 'Electricity & Public Lighting Dept',
        severity: 'High',
        latitude: 19.0761,
        longitude: 72.8774,
        address: 'Andheri West, Mumbai, Maharashtra',
        ward: 'Ward 11 - South Market',
        shardId: 'shard_west',
        imageUrl: TINY_PNG
      });
    expect(created.status).toBe(201);
    const cid = created.body.id;

    // Assign worker
    const assigned = await request(app)
      .post(`/api/complaints/${cid}/assign`)
      .set('Authorization', `Bearer ${adm.body.token}`)
      .send({ workerId: wrk.body.user.id });
    expect(assigned.status).toBe(200);
    expect(assigned.body.status).toBe('Assigned');

    // Worker -> In Progress
    const inProg = await request(app)
      .patch(`/api/complaints/${cid}/worker-status`)
      .set('Authorization', `Bearer ${wrk.body.token}`)
      .send({ status: 'In Progress' });
    expect(inProg.status).toBe(200);
    expect(inProg.body.status).toBe('In Progress');

    // >50m proof rejected (400)
    const far = await request(app)
      .post(`/api/complaints/${cid}/worker-resolve`)
      .set('Authorization', `Bearer ${wrk.body.token}`)
      .send({
        afterImageUrl: TINY_PNG,
        afterLocation: { latitude: 19.085, longitude: 72.8774 },
        notes: 'Too far'
      });
    expect(far.status).toBe(400);
    expect(far.body.distanceMeters).toBeGreaterThan(50);

    // <=50m proof accepted -> Pending Verification
    const near = await request(app)
      .post(`/api/complaints/${cid}/worker-resolve`)
      .set('Authorization', `Bearer ${wrk.body.token}`)
      .send({
        afterImageUrl: TINY_PNG,
        afterLocation: { latitude: 19.0762, longitude: 72.8775 },
        notes: 'Replaced fixture'
      });
    expect(near.status).toBe(200);
    expect(near.body.status).toBe('Pending Verification');
    expect(near.body.verificationDueAt).toBeTruthy();

    // Citizen reopens
    const reopened = await request(app)
      .post(`/api/complaints/${cid}/citizen-verify`)
      .set('Authorization', `Bearer ${cit.body.token}`)
      .send({ action: 'reopen', reason: 'Light still flickering' });
    expect(reopened.status).toBe(200);
    expect(reopened.body.status).toBe('Reopened');
    expect(reopened.body.verificationDueAt).toBeNull();

    // Worker re-submits <=50m & citizen confirms
    await request(app)
      .post(`/api/complaints/${cid}/worker-resolve`)
      .set('Authorization', `Bearer ${wrk.body.token}`)
      .send({
        afterImageUrl: TINY_PNG,
        afterLocation: { latitude: 19.0761, longitude: 72.8774 },
        notes: 'Replaced driver'
      });
    const confirmed = await request(app)
      .post(`/api/complaints/${cid}/citizen-verify`)
      .set('Authorization', `Bearer ${cit.body.token}`)
      .send({ action: 'confirm' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('Resolved');
  });

  it('4. SLA Escalation L1 Cooldown & 48h Auto-Resolution Sweep', async () => {
    const overdue = await db.createComplaint({
      userId: 'usr-citizen-01',
      userName: 'Rajesh Kumar Sharma',
      userEmail: 'citizen@example.com',
      issueId: 'vitest-sla-1',
      issueTitle: 'Overdue Water Leak',
      category: 'Water Supply & Sewerage',
      department: 'Water Supply & Sewerage Board',
      severity: 'High',
      latitude: 12.9716,
      longitude: 77.5946,
      address: 'Indiranagar, Bengaluru',
      ward: 'Ward 14 - Indiranagar',
      shardId: 'shard_south',
      slaDueAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      imageUrl: TINY_PNG
    });

    const sweep1 = await runSlaSweepOnce();
    expect(sweep1.escalatedIds).toContain(overdue.id);

    const afterL1 = await db.getComplaintById(overdue.id);
    expect(afterL1.status).toBe('Escalated');
    expect(afterL1.escalationLevel).toBe(1);

    // Immediate second sweep must NOT jump to Level 2 due to cooldown extension
    const sweep2 = await runSlaSweepOnce();
    expect(sweep2.escalatedIds).not.toContain(overdue.id);
    const afterSweep2 = await db.getComplaintById(overdue.id);
    expect(afterSweep2.escalationLevel).toBe(1);

    // Test 48h auto-resolution
    const { DatabaseSync } = await import('node:sqlite');
    const rawDb = new DatabaseSync(TEST_DB_PATH);
    rawDb
      .prepare("UPDATE complaints SET status = 'Pending Verification', verification_due_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 1000).toISOString(), overdue.id);
    rawDb.close();

    const sweep3 = await runSlaSweepOnce();
    expect(sweep3.autoResolvedIds).toContain(overdue.id);
    const resolved = await db.getComplaintById(overdue.id);
    expect(resolved.status).toBe('Resolved');
  });

  it('5. WhatsApp Webhook HMAC, 2-Step Intake & PII-Safe Public Tracker', async () => {
    const verifyRes = await request(app).get(
      '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=civicpulse_wa_verify_2026&hub.challenge=CHALLENGE_OK'
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.text).toBe('CHALLENGE_OK');

    const msg1Body = {
      entry: [{ changes: [{ value: { messages: [{ from: '919825088888', type: 'image', image: { id: 'wa1', url: '/uploads/wa-test.webp', caption: 'Blocked Culvert' } }] } }] }]
    };
    // Invalid HMAC rejected
    const badHmac = await request(app)
      .post('/api/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .send(msg1Body);
    expect(badHmac.status).toBe(401);

    // Valid HMAC step 1 (photo) -> awaiting_location
    const { raw: raw1, sig: sig1 } = signWaPayload(msg1Body);
    const step1 = await request(app)
      .post('/api/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sig1)
      .send(raw1);
    expect(step1.status).toBe(200);
    expect(step1.body.stage).toBe('awaiting_location');

    // Valid HMAC step 2 (location) -> creates ticket
    const msg2Body = {
      entry: [{ changes: [{ value: { messages: [{ from: '919825088888', type: 'location', location: { latitude: 21.19, longitude: 72.81, address: 'Surat West' } }] } }] }]
    };
    const { raw: raw2, sig: sig2 } = signWaPayload(msg2Body);
    const step2 = await request(app)
      .post('/api/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sig2)
      .send(raw2);
    expect(step2.status).toBe(200);
    expect(step2.body.action).toBe('created');

    // Public tracker strips all PII
    const pub = await request(app).get(`/api/public/track/${step2.body.complaintId}`);
    expect(pub.status).toBe(200);
    expect(pub.body.id).toBe(step2.body.complaintId);
    expect(pub.body.userEmail).toBeUndefined();
    expect(pub.body.userPhone).toBeUndefined();
    expect(pub.body.userName).toBeUndefined();
  });

  it('6. DPDP Act 2023 Data Export & Account Anonymization', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });
    const exp = await request(app)
      .get('/api/me/data-export')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(exp.status).toBe(200);
    expect(exp.body.profile.email).toBe('citizen@example.com');

    const del = await request(app)
      .delete('/api/me/account')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(del.status).toBe(200);

    // Anonymized account cannot log in again
    const loginAfter = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@example.com', password: 'Citizen@123' });
    expect([401, 403]).toContain(loginAfter.status);
  });

  it('7. Hybrid Tamper-Evident Multi-Shard Blockchain Ledger & Tamper Detection', async () => {
    const adm = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@civicpulse.gov', password: 'Admin@123' });
    const cit = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav.mehta@gmail.com', password: 'Google@123' });
    const wrk = await request(app)
      .post('/api/auth/login')
      .send({ email: 'worker.west@civicpulse.gov', password: 'Worker@123' });

    // Legacy pre-ledger complaint (created without ledger anchor) returns LEGACY_UNANCHORED
    const legacyComp = await db.createComplaint({
      userId: wrk.body.user.id,
      userName: wrk.body.user.name,
      userEmail: wrk.body.user.email,
      issueId: 'vitest-legacy-1',
      issueTitle: 'Pre-Ledger Legacy Issue',
      category: 'Roads & Footpaths',
      department: 'Roads & Infrastructure Dept',
      severity: 'Low',
      latitude: 21.1702,
      longitude: 72.8311,
      address: 'Ring Road, Surat',
      ward: 'Ward 1 - Central Market',
      shardId: 'shard_west',
      imageUrl: TINY_PNG
    });
    const legacyProof = await request(app).get(`/api/public/track/${legacyComp.id}/proof`);
    expect(legacyProof.status).toBe(200);
    expect(legacyProof.body.status).toBe('LEGACY_UNANCHORED');

    const sharp = (await import('sharp')).default;
    const validPngBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 100, g: 120, b: 140 } }
    }).png().toBuffer();
    const validPng = `data:image/png;base64,${validPngBuf.toString('base64')}`;

    const up = await request(app)
      .post('/api/upload')
      .set('Authorization', `Bearer ${adm.body.token}`)
      .send({ base64Image: validPng, filename: 'ledger-evidence.png' });
    expect(up.status).toBe(200);
    expect(up.body.mediaHash).toMatch(/^[a-f0-9]{64}$/);

    const created = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${adm.body.token}`)
      .send({
        issueId: 'vitest-ledger-1',
        issueTitle: 'Ledger Test Pothole',
        category: 'Roads & Footpaths',
        department: 'Roads & Infrastructure Dept',
        severity: 'High',
        description: 'Testing multi-shard blockchain ledger',
        ward: 'Ward 4 - Green Park',
        address: 'Adajan, Surat',
        latitude: 21.195,
        longitude: 72.795,
        shardId: 'shard_west',
        imageUrl: up.body.url,
        mediaHash: up.body.mediaHash
      });
    expect(created.status).toBe(201);
    const cid = created.body.id;

    const assigned = await request(app)
      .post(`/api/complaints/${cid}/assign`)
      .set('Authorization', `Bearer ${adm.body.token}`)
      .send({ workerId: wrk.body.user.id });
    expect(assigned.status).toBe(200);

    const proofRes = await request(app)
      .post(`/api/complaints/${cid}/worker-resolve`)
      .set('Authorization', `Bearer ${wrk.body.token}`)
      .send({
        afterImageUrl: up.body.url,
        afterLocation: { latitude: 21.1951, longitude: 72.7951 },
        notes: 'Filled pothole with hot mix',
        resolutionMediaHash: up.body.mediaHash
      });
    expect(proofRes.status).toBe(200);

    // Verify chain & ticket proof
    const chainCheck = await request(app).get('/api/public/verify-chain?shard=shard_west');
    expect(chainCheck.status).toBe(200);
    expect(chainCheck.body.valid).toBe(true);

    const ticketProof = await request(app).get(`/api/public/track/${cid}/proof`);
    expect(ticketProof.status).toBe(200);
    expect(ticketProof.body.valid).toBe(true);
    expect(ticketProof.body.dbMatchesLedger).toBe(true);
    expect(ticketProof.body.status).toBe('VERIFIED');
    expect(ticketProof.body.blocks.map(b => b.eventType)).toEqual(['CREATED', 'ASSIGNED', 'FIELD_PROOF']);

    // Ensure zero PII in ledger snapshot
    const serialized = JSON.stringify(ticketProof.body.blocks);
    expect(serialized).not.toContain('aarav.mehta@gmail.com');

    // Tamper Test A: Direct SQL update on complaints.status
    const { DatabaseSync } = await import('node:sqlite');
    const rawDb = new DatabaseSync(TEST_DB_PATH);
    rawDb.prepare("UPDATE complaints SET status = 'Resolved' WHERE id = ?").run(cid);

    const dbTamperProof = await request(app).get(`/api/public/track/${cid}/proof`);
    expect(dbTamperProof.body.dbMatchesLedger).toBe(false);
    expect(dbTamperProof.body.status).toBe('TAMPER_DETECTED');

    // Restore complaint status, then Tamper Test B: Direct SQL update on blockchain_ledger
    const origSnap = rawDb
      .prepare("SELECT payload_snapshot FROM blockchain_ledger WHERE complaint_id = ? AND event_type = 'CREATED'")
      .get(cid).payload_snapshot;
    rawDb.prepare("UPDATE complaints SET status = 'Pending Verification' WHERE id = ?").run(cid);
    rawDb
      .prepare("UPDATE blockchain_ledger SET payload_snapshot = '{\"status\":\"Hacked\"}' WHERE complaint_id = ? AND event_type = 'CREATED'")
      .run(cid);

    const chainTampered = await request(app).get('/api/public/verify-chain?shard=shard_west');
    expect(chainTampered.status).toBe(200);
    expect(chainTampered.body.valid).toBe(false);
    expect(chainTampered.body.brokenAt).toBeTruthy();

    // Restore original snapshot so subsequent tests see a valid chain
    rawDb
      .prepare("UPDATE blockchain_ledger SET payload_snapshot = ? WHERE complaint_id = ? AND event_type = 'CREATED'")
      .run(origSnap, cid);
    rawDb.close();
  });

  it('8. Cross-shard ledger ordering returns newest blocks first and verify-chain passes', async () => {
    const { appendBlock } = await import('../src/services/blockchainService.js');
    const bSouth = await appendBlock(db, {
      shardId: 'shard_south',
      complaintId: 'CP-2026-ORDER-1',
      eventType: 'CREATED',
      actorRole: 'CITIZEN',
      data: { status: 'Pending', category: 'Roads & Footpaths' }
    });
    await new Promise(r => setTimeout(r, 20));
    const bNorth = await appendBlock(db, {
      shardId: 'shard_north',
      complaintId: 'CP-2026-ORDER-2',
      eventType: 'CREATED',
      actorRole: 'CITIZEN',
      data: { status: 'Pending', category: 'Water Supply & Sewerage' }
    });

    const ledgerRes = await request(app).get('/api/public/ledger?limit=500&offset=-5');
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.limit).toBe(100);
    expect(ledgerRes.body.offset).toBe(0);

    const blocks = ledgerRes.body.blocks;
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    const idxNorth = blocks.findIndex(b => b.id === bNorth.id);
    const idxSouth = blocks.findIndex(b => b.id === bSouth.id);
    expect(idxNorth).toBeGreaterThanOrEqual(0);
    expect(idxSouth).toBeGreaterThan(idxNorth);
    for (let i = 1; i < blocks.length; i++) {
      expect(blocks[i - 1].timestamp >= blocks[i].timestamp).toBe(true);
    }

    const verifyAll = await request(app).get('/api/public/verify-chain');
    expect(verifyAll.status).toBe(200);
    expect(verifyAll.body.valid).toBe(true);
  });
});
