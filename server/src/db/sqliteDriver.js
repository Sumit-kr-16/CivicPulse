import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { DATA_DIR, SQLITE_DB_PATH } from '../config/env.js';
import { resolveShard, haversineKm } from '../../sharding.js';
import { seedUsers, seedOrganizations, loadLegacyUsers, loadLegacyComplaints } from './seedData.js';
import { mapUserRow, mapComplaintRow, mapNotificationRow, mapUserNotificationRow, mapOrganizationRow, computeStats } from './mappers.js';

const DB_FILE = SQLITE_DB_PATH;

export function createSqliteDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const sqlite = new DatabaseSync(DB_FILE);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      phone TEXT DEFAULT '',
      ward TEXT DEFAULT 'Central Municipal Zone',
      address TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'citizen',
      department TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      provider_id TEXT,
      digilocker_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS otps (
      email TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      user_name TEXT NOT NULL,
      user_email TEXT NOT NULL,
      user_phone TEXT DEFAULT '',
      issue_id TEXT,
      issue_title TEXT NOT NULL,
      category TEXT,
      department TEXT,
      severity TEXT DEFAULT 'Medium',
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy REAL DEFAULT 5,
      address TEXT NOT NULL,
      ward TEXT DEFAULT 'Central Municipal Zone',
      image_url TEXT,
      image_thumb_url TEXT,
      geotag_verified INTEGER NOT NULL DEFAULT 1,
      admin_notes TEXT DEFAULT '',
      resolution_image_url TEXT,
      resolution_at TEXT,
      resolution_latitude REAL,
      resolution_longitude REAL,
      resolution_admin_email TEXT,
      resolution_notes TEXT,
      shard_id TEXT DEFAULT 'shard_west',
      state TEXT DEFAULT '',
      city TEXT DEFAULT '',
      routed_office TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS complaint_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      comment TEXT DEFAULT '',
      timestamp TEXT NOT NULL,
      actor TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_verification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      email TEXT NOT NULL,
      provider TEXT NOT NULL,
      verification_mode TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS office_notifications (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      shard_id TEXT NOT NULL,
      office_id TEXT DEFAULT '',
      office_name TEXT NOT NULL,
      office_email TEXT DEFAULT '',
      city TEXT DEFAULT '',
      state TEXT DEFAULT '',
      ward TEXT DEFAULT '',
      issue_title TEXT NOT NULL,
      category TEXT DEFAULT '',
      severity TEXT DEFAULT 'Medium',
      distance_meters INTEGER DEFAULT 0,
      bearing TEXT DEFAULT '',
      channel TEXT DEFAULT 'in_app+email',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'MUNICIPAL',
      shard_id TEXT NOT NULL DEFAULT 'shard_west',
      geofence_json TEXT,
      sla_overrides_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      organization_id TEXT DEFAULT 'org_gov_default',
      actor_id TEXT,
      actor_role TEXT DEFAULT 'system',
      action TEXT NOT NULL,
      entity_type TEXT DEFAULT '',
      entity_id TEXT DEFAULT '',
      details_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS complaint_supporters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      evidence_image_url TEXT,
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE (complaint_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS user_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      complaint_id TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      keys_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS whatsapp_sessions (
      phone TEXT PRIMARY KEY,
      image_url TEXT,
      latitude REAL,
      longitude REAL,
      address TEXT DEFAULT '',
      issue_title TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);

  // Safe migration for pre-existing local SQLite files
  const userCols = sqlite.prepare("PRAGMA table_info('users')").all().map(c => c.name);
  if (!userCols.includes('organization_id')) sqlite.exec("ALTER TABLE users ADD COLUMN organization_id TEXT DEFAULT 'org_gov_default'");
  if (!userCols.includes('dpdp_consent_at')) sqlite.exec('ALTER TABLE users ADD COLUMN dpdp_consent_at TEXT');
  if (!userCols.includes('deleted_at')) sqlite.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');

  const compCols = sqlite.prepare("PRAGMA table_info('complaints')").all().map(c => c.name);
  if (!compCols.includes('shard_id')) sqlite.exec("ALTER TABLE complaints ADD COLUMN shard_id TEXT DEFAULT 'shard_west'");
  if (!compCols.includes('state')) sqlite.exec("ALTER TABLE complaints ADD COLUMN state TEXT DEFAULT ''");
  if (!compCols.includes('city')) sqlite.exec("ALTER TABLE complaints ADD COLUMN city TEXT DEFAULT ''");
  if (!compCols.includes('routed_office')) sqlite.exec('ALTER TABLE complaints ADD COLUMN routed_office TEXT');
  if (!compCols.includes('organization_id')) sqlite.exec("ALTER TABLE complaints ADD COLUMN organization_id TEXT DEFAULT 'org_gov_default'");
  if (!compCols.includes('ai_metadata')) sqlite.exec('ALTER TABLE complaints ADD COLUMN ai_metadata TEXT');
  if (!compCols.includes('supporter_count')) sqlite.exec('ALTER TABLE complaints ADD COLUMN supporter_count INTEGER NOT NULL DEFAULT 1');
  if (!compCols.includes('assigned_worker_id')) sqlite.exec('ALTER TABLE complaints ADD COLUMN assigned_worker_id TEXT');
  if (!compCols.includes('assigned_worker_name')) sqlite.exec('ALTER TABLE complaints ADD COLUMN assigned_worker_name TEXT');
  if (!compCols.includes('assigned_at')) sqlite.exec('ALTER TABLE complaints ADD COLUMN assigned_at TEXT');
  if (!compCols.includes('verification_due_at')) sqlite.exec('ALTER TABLE complaints ADD COLUMN verification_due_at TEXT');
  if (!compCols.includes('reopen_reason')) sqlite.exec("ALTER TABLE complaints ADD COLUMN reopen_reason TEXT DEFAULT ''");
  if (!compCols.includes('resolution_distance_meters')) sqlite.exec('ALTER TABLE complaints ADD COLUMN resolution_distance_meters INTEGER');
  if (!compCols.includes('escalation_level')) sqlite.exec('ALTER TABLE complaints ADD COLUMN escalation_level INTEGER NOT NULL DEFAULT 0');
  if (!compCols.includes('sla_due_at')) sqlite.exec('ALTER TABLE complaints ADD COLUMN sla_due_at TEXT');

  const notifCols = sqlite.prepare("PRAGMA table_info('office_notifications')").all().map(c => c.name);
  if (!notifCols.includes('organization_id')) sqlite.exec("ALTER TABLE office_notifications ADD COLUMN organization_id TEXT DEFAULT 'org_gov_default'");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS media_files (
      filename TEXT PRIMARY KEY,
      content_type TEXT NOT NULL DEFAULT 'image/webp',
      data_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blockchain_ledger (
      id TEXT PRIMARY KEY,
      shard_id TEXT NOT NULL,
      block_index INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      complaint_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      payload_snapshot TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      previous_hash TEXT NOT NULL,
      block_hash TEXT NOT NULL,
      UNIQUE (shard_id, block_index)
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_complaint_id ON blockchain_ledger(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_shard_id ON blockchain_ledger(shard_id, block_index);
  `);

  for (const org of seedOrganizations) {
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO organizations (id, name, type, shard_id, geofence_json, sla_overrides_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(org.id, org.name, org.type, org.shardId, JSON.stringify(org.geofence), JSON.stringify(org.slaOverrides), org.createdAt);
  }

  function insertUser(u) {
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO users (id, name, email, password_hash, phone, ward, address, role, department, auth_provider, provider_id, digilocker_verified, organization_id, dpdp_consent_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        u.id, u.name, u.email.toLowerCase().trim(), u.passwordHash || null,
        u.phone || '', u.ward || 'Central Municipal Zone', u.address || '',
        u.role || 'citizen', u.department || null, u.authProvider || 'local',
        u.providerId || null, u.digilockerVerified ? 1 : 0, u.organizationId || 'org_gov_default',
        u.dpdpConsentAt || null, u.createdAt || new Date().toISOString()
      );
  }

  function insertComplaint(c) {
    const rp = c.resolutionProof || null;
    const shardId = c.shardId || resolveShard({ latitude: c.latitude, longitude: c.longitude, state: c.state, address: c.address });
    sqlite
      .prepare(
        `INSERT INTO complaints (
          id, user_id, user_name, user_email, user_phone, issue_id, issue_title,
          category, department, severity, description, status, latitude, longitude,
          accuracy, address, ward, image_url, image_thumb_url, geotag_verified,
          admin_notes, resolution_image_url, resolution_at, resolution_latitude,
          resolution_longitude, resolution_admin_email, resolution_notes,
          shard_id, state, city, routed_office, ai_metadata, sla_due_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        c.id, c.userId, c.userName, c.userEmail, c.userPhone || '',
        c.issueId || null, c.issueTitle, c.category || null, c.department || null,
        c.severity || 'Medium', c.description || '', c.status || 'Pending',
        Number(c.latitude), Number(c.longitude), Number(c.accuracy ?? 5),
        c.address, c.ward || 'Central Municipal Zone', c.imageUrl || null,
        c.imageThumbUrl || c.imageUrl || null, c.geotagVerified ? 1 : 0,
        c.adminNotes || '', rp ? rp.resolvedImageUrl || null : null,
        rp ? rp.resolvedAt || null : null,
        rp && rp.resolvedLatitude != null ? Number(rp.resolvedLatitude) : null,
        rp && rp.resolvedLongitude != null ? Number(rp.resolvedLongitude) : null,
        rp ? rp.adminEmail || null : null, rp ? rp.notes || null : null,
        shardId, c.state || '', c.city || '',
        c.routedOffice ? JSON.stringify(c.routedOffice) : null,
        c.aiMetadata ? JSON.stringify(c.aiMetadata) : null,
        c.slaDueAt || null, c.createdAt, c.updatedAt
      );

    const tlStmt = sqlite.prepare(
      'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const item of c.timeline || []) {
      tlStmt.run(c.id, item.status, item.title, item.comment || '', item.timestamp, item.actor);
    }
  }

  for (const u of seedUsers) insertUser(u);
  if (sqlite.prepare('SELECT COUNT(*) AS count FROM users').get().count === 0) {
    for (const u of loadLegacyUsers()) insertUser(u);
  }
  if (sqlite.prepare('SELECT COUNT(*) AS count FROM complaints').get().count === 0) {
    for (const c of loadLegacyComplaints()) insertComplaint(c);
  }

  return {
    ready: Promise.resolve(),

    async getDatabaseInfo() {
      const users = sqlite.prepare('SELECT COUNT(*) AS count FROM users').get().count;
      const complaints = sqlite.prepare('SELECT COUNT(*) AS count FROM complaints').get().count;
      const verificationLogs = sqlite.prepare('SELECT COUNT(*) AS count FROM auth_verification_logs').get().count;
      return { engine: 'sqlite (local fallback)', file: `server/data/${path.basename(DB_FILE)}`, users, complaints, verificationLogs };
    },

    async logAuthVerification({ userId = null, email, provider, verificationMode, verified = true }) {
      sqlite
        .prepare(
          'INSERT INTO auth_verification_logs (user_id, email, provider, verification_mode, verified, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(userId, email.toLowerCase().trim(), provider, verificationMode, verified ? 1 : 0, new Date().toISOString());
    },

    async getUsers() {
      return sqlite.prepare('SELECT * FROM users ORDER BY created_at DESC').all().map(r => mapUserRow(r, true));
    },

    async getSafeUsers({ shardId, organizationId } = {}) {
      let list = sqlite.prepare('SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC').all().map(r => {
        const u = mapUserRow(r, false);
        u.shardId = resolveShard({ address: `${u.address} ${u.ward}` });
        return u;
      });
      if (organizationId && organizationId !== 'All') {
        list = list.filter(u => u.organizationId === organizationId);
      }
      if (shardId && shardId !== 'All') {
        list = list.filter(u => u.role !== 'admin' && u.role !== 'SUPER_ADMIN' && u.role !== 'field_worker' && u.shardId === shardId);
      }
      return list;
    },

    async getWorkers({ shardId, organizationId } = {}) {
      let list = sqlite.prepare("SELECT * FROM users WHERE deleted_at IS NULL AND LOWER(role) = 'field_worker' ORDER BY name ASC").all().map(r => {
        const u = mapUserRow(r, false);
        u.shardId = resolveShard({ address: `${u.address} ${u.ward}` });
        return u;
      });
      if (organizationId && organizationId !== 'All') {
        list = list.filter(u => u.organizationId === organizationId);
      }
      if (shardId && shardId !== 'All') {
        list = list.filter(u => u.shardId === shardId);
      }
      const counts = sqlite
        .prepare("SELECT assigned_worker_id, COUNT(*) AS resolved_count FROM complaints WHERE status IN ('Pending Verification', 'Resolved') AND assigned_worker_id IS NOT NULL GROUP BY assigned_worker_id")
        .all();
      const countMap = new Map(counts.map(r => [r.assigned_worker_id, r.resolved_count]));
      return list.map(w => ({ ...w, resolvedCount: countMap.get(w.id) || 0 }));
    },

    async getOrganizations() {
      return sqlite.prepare('SELECT * FROM organizations ORDER BY created_at ASC').all().map(mapOrganizationRow);
    },

    async saveRefreshToken({ id, userId, tokenHash, expiresAt }) {
      sqlite
        .prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, userId, tokenHash, Number(expiresAt), new Date().toISOString());
    },

    async findRefreshToken(tokenHash) {
      return sqlite.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?').get(tokenHash) || null;
    },

    async revokeRefreshToken(tokenHash) {
      sqlite.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?').run(new Date().toISOString(), tokenHash);
    },

    async revokeAllUserRefreshTokens(userId) {
      sqlite.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(new Date().toISOString(), userId);
    },

    async logAudit({ organizationId = 'org_gov_default', actorId = null, actorRole = 'system', action, entityType = '', entityId = '', details = {} }) {
      sqlite
        .prepare(
          `INSERT INTO audit_logs (organization_id, actor_id, actor_role, action, entity_type, entity_id, details_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(organizationId, actorId, actorRole, action, entityType, entityId, JSON.stringify(details), new Date().toISOString());
    },

    async recordDpdpConsent(userId, consentAt = new Date().toISOString()) {
      sqlite.prepare('UPDATE users SET dpdp_consent_at = COALESCE(dpdp_consent_at, ?) WHERE id = ?').run(consentAt, userId);
    },

    async anonymizeUserAccount(userId) {
      const now = new Date().toISOString();
      const anonymizedEmail = `deleted-${userId}@anonymized.local`;
      sqlite
        .prepare(
          `UPDATE users SET
            name = 'Deleted Citizen',
            email = ?,
            password_hash = NULL,
            phone = '',
            address = 'Anonymized (DPDP Erasure)',
            provider_id = NULL,
            digilocker_verified = 0,
            deleted_at = ?
           WHERE id = ?`
        )
        .run(anonymizedEmail, now, userId);
      sqlite
        .prepare("UPDATE complaints SET user_name = 'Deleted Citizen', user_email = ?, user_phone = '' WHERE user_id = ?")
        .run(anonymizedEmail, userId);
      await this.revokeAllUserRefreshTokens(userId);
    },

    async getAuthVerificationLogs(limit = 50) {
      return sqlite
        .prepare('SELECT id, user_id, email, provider, verification_mode, verified, created_at FROM auth_verification_logs ORDER BY id DESC LIMIT ?')
        .all(limit)
        .map(r => ({
          id: r.id,
          userId: r.user_id,
          email: r.email,
          provider: r.provider,
          verificationMode: r.verification_mode,
          verified: Boolean(r.verified),
          createdAt: r.created_at
        }));
    },

    async createOfficeNotification(data) {
      const id = 'notif-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const createdAt = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO office_notifications (
            id, complaint_id, shard_id, office_id, office_name, office_email,
            city, state, ward, issue_title, category, severity,
            distance_meters, bearing, channel, is_read, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
          id, data.complaintId, data.shardId || 'shard_west', data.officeId || '',
          data.officeName || 'Area Municipal Office', data.officeEmail || '',
          data.city || '', data.state || '', data.ward || '',
          data.issueTitle || '', data.category || '', data.severity || 'Medium',
          Math.round(Number(data.distanceMeters) || 0), data.bearing || '',
          data.channel || 'in_app+email', createdAt
        );
      return { id, ...data, isRead: false, createdAt };
    },

    async getOfficeNotifications({ shardId, limit = 50 } = {}) {
      const lim = Math.min(Number(limit) || 50, 200);
      const rows =
        shardId && shardId !== 'All'
          ? sqlite.prepare('SELECT * FROM office_notifications WHERE shard_id = ? ORDER BY created_at DESC LIMIT ?').all(shardId, lim)
          : sqlite.prepare('SELECT * FROM office_notifications ORDER BY created_at DESC LIMIT ?').all(lim);
      return rows.map(mapNotificationRow);
    },

    async markOfficeNotificationRead(id) {
      sqlite.prepare('UPDATE office_notifications SET is_read = 1 WHERE id = ?').run(id);
    },

    async markAllOfficeNotificationsRead(shardId) {
      if (shardId && shardId !== 'All') {
        sqlite.prepare('UPDATE office_notifications SET is_read = 1 WHERE shard_id = ?').run(shardId);
      } else {
        sqlite.prepare('UPDATE office_notifications SET is_read = 1').run();
      }
    },

    async findUserByEmail(email) {
      if (!email) return null;
      const row = sqlite.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email.trim().toLowerCase());
      return mapUserRow(row, true);
    },

    async findUserByProviderId(authProvider, providerId) {
      if (!providerId) return null;
      const row = sqlite
        .prepare('SELECT * FROM users WHERE auth_provider = ? AND LOWER(provider_id) = ?')
        .get(authProvider, providerId.trim().toLowerCase());
      return mapUserRow(row, true);
    },

    async findUserById(id) {
      const row = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(id);
      return mapUserRow(row, true);
    },

    async createUser(userData) {
      const newUser = {
        id: 'usr-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        name: userData.name.trim(),
        email: userData.email.toLowerCase().trim(),
        passwordHash: userData.password ? bcrypt.hashSync(userData.password, 10) : null,
        phone: userData.phone ? userData.phone.replace(/\D/g, '') : '',
        ward: userData.ward || 'Central Municipal Zone',
        address: userData.address || '',
        role: userData.role || 'citizen',
        department: userData.department || null,
        authProvider: userData.authProvider || 'local',
        providerId: userData.providerId || null,
        digilockerVerified: Boolean(userData.digilockerVerified),
        organizationId: userData.organizationId || 'org_gov_default',
        dpdpConsentAt: userData.dpdpConsentAt || null,
        createdAt: new Date().toISOString()
      };
      insertUser(newUser);
      const { passwordHash, ...safeUser } = newUser;
      return safeUser;
    },

    async findOrCreateOAuthUser({ email, name, phone = '', address = '', authProvider, providerId = null, digilockerVerified = false }) {
      const cleanEmail = email ? email.toLowerCase().trim() : '';
      let row = cleanEmail ? sqlite.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(cleanEmail) : null;
      if (!row && providerId) {
        row = sqlite.prepare('SELECT * FROM users WHERE auth_provider = ? AND provider_id = ?').get(authProvider, providerId);
      }
      if (row) {
        if (providerId && !row.provider_id) {
          sqlite.prepare('UPDATE users SET provider_id = ? WHERE id = ?').run(providerId, row.id);
          row.provider_id = providerId;
        }
        if (digilockerVerified && !row.digilocker_verified) {
          sqlite.prepare('UPDATE users SET digilocker_verified = 1 WHERE id = ?').run(row.id);
          row.digilocker_verified = 1;
        }
        return { user: mapUserRow(row, false), isNew: false };
      }
      const user = await this.createUser({
        name: name || 'CivicPulse Citizen',
        email: cleanEmail,
        password: null,
        phone,
        address,
        role: 'citizen',
        authProvider,
        providerId,
        digilockerVerified
      });
      return { user, isNew: true };
    },

    async updatePassword(email, newPassword) {
      const cleanEmail = email.toLowerCase().trim();
      const row = sqlite.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(cleanEmail);
      if (!row) return null;
      const hash = bcrypt.hashSync(newPassword, 10);
      sqlite.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.id);
      return mapUserRow(sqlite.prepare('SELECT * FROM users WHERE id = ?').get(row.id), false);
    },

    async generateOtp(email) {
      const cleanEmail = email.toLowerCase().trim();
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      sqlite
        .prepare('INSERT INTO otps (email, code, expires_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET code = excluded.code, expires_at = excluded.expires_at')
        .run(cleanEmail, code, expiresAt);
      console.log(`[OTP] Generated verification OTP for ${cleanEmail}: ${code}`);
      return code;
    },

    async verifyOtp(email, code) {
      const cleanEmail = email.toLowerCase().trim();
      const stored = sqlite.prepare('SELECT code, expires_at FROM otps WHERE email = ?').get(cleanEmail);
      if (!stored) return false;
      if (Date.now() > stored.expires_at) {
        sqlite.prepare('DELETE FROM otps WHERE email = ?').run(cleanEmail);
        return false;
      }
      if (stored.code.trim() === code.toString().trim()) {
        sqlite.prepare('DELETE FROM otps WHERE email = ?').run(cleanEmail);
        return true;
      }
      return false;
    },

    async getComplaints(filter = {}) {
      const conditions = [];
      const params = [];
      if (filter.userId) { conditions.push('user_id = ?'); params.push(filter.userId); }
      if (filter.assignedWorkerId) { conditions.push('assigned_worker_id = ?'); params.push(filter.assignedWorkerId); }
      if (filter.organizationId && filter.organizationId !== 'All') { conditions.push('organization_id = ?'); params.push(filter.organizationId); }
      if (filter.shardId && filter.shardId !== 'All') { conditions.push('shard_id = ?'); params.push(filter.shardId); }
      if (filter.status && filter.status !== 'All') { conditions.push('LOWER(status) = ?'); params.push(filter.status.toLowerCase()); }
      if (filter.category && filter.category !== 'All') { conditions.push('category = ?'); params.push(filter.category); }
      if (filter.department && filter.department !== 'All') { conditions.push('department = ?'); params.push(filter.department); }
      if (filter.ward && filter.ward !== 'All') { conditions.push('ward = ?'); params.push(filter.ward); }
      if (filter.search) {
        const q = `%${filter.search.toLowerCase()}%`;
        conditions.push('(LOWER(id) LIKE ? OR LOWER(issue_title) LIKE ? OR LOWER(address) LIKE ? OR LOWER(category) LIKE ?)');
        params.push(q, q, q, q);
      }
      const limit = Math.min(Math.max(Number(filter.limit) || 50, 1), 200);
      const offset = Math.max(Number(filter.offset) || 0, 0);
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = sqlite
        .prepare(`SELECT * FROM complaints ${whereClause} ORDER BY datetime(created_at) DESC LIMIT ? OFFSET ?`)
        .all(...params, limit, offset);
      let mapped = rows.map(r => {
        const tl = sqlite.prepare('SELECT status, title, comment, timestamp, actor FROM complaint_timeline WHERE complaint_id = ? ORDER BY id ASC').all(r.id);
        return mapComplaintRow(r, tl);
      });
      if (filter.lat != null && filter.lng != null && filter.radiusKm) {
        const lat = Number(filter.lat);
        const lng = Number(filter.lng);
        const rad = Number(filter.radiusKm);
        mapped = mapped.filter(c => haversineKm(lat, lng, c.latitude, c.longitude) <= rad);
      }
      return mapped;
    },

    async getComplaintById(id) {
      const row = sqlite.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
      if (!row) return null;
      const tl = sqlite.prepare('SELECT status, title, comment, timestamp, actor FROM complaint_timeline WHERE complaint_id = ? ORDER BY id ASC').all(id);
      return mapComplaintRow(row, tl);
    },

    async createComplaint(data) {
      const newId = 'CP-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      const nowObj = new Date();
      const now = nowObj.toISOString();
      const slaHoursMap = { 'Critical Crisis': 4, Critical: 4, High: 12, Medium: 24, Low: 48 };
      const slaHours = slaHoursMap[data.severity] || 24;
      const slaDueAt = data.slaDueAt || new Date(nowObj.getTime() + slaHours * 3600 * 1000).toISOString();
      const newComplaint = {
        id: newId,
        userId: data.userId,
        userName: data.userName,
        userEmail: data.userEmail,
        userPhone: data.userPhone || '',
        issueId: data.issueId,
        issueTitle: data.issueTitle,
        category: data.category,
        department: data.department,
        severity: data.severity || 'Medium',
        description: data.description || '',
        status: 'Pending',
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        accuracy: Number(data.accuracy || 5),
        address: data.address || `${Number(data.latitude).toFixed(5)}, ${Number(data.longitude).toFixed(5)}`,
        ward: data.ward || 'Central Municipal Zone',
        imageUrl: data.imageUrl || null,
        imageThumbUrl: data.imageThumbUrl || data.imageUrl || null,
        geotagVerified: Boolean(data.geotagVerified ?? true),
        shardId: data.shardId || resolveShard({ latitude: data.latitude, longitude: data.longitude, state: data.state, address: data.address }),
        state: data.state || '',
        city: data.city || '',
        routedOffice: data.routedOffice || null,
        slaDueAt,
        createdAt: now,
        updatedAt: now,
        timeline: [{ status: 'Submitted', title: 'Grievance Registered', comment: 'Citizen logged issue with geotagged evidence and coordinates.', timestamp: now, actor: `${data.userName} (Citizen)` }],
        adminNotes: '',
        aiMetadata: data.aiMetadata || null,
        resolutionProof: null
      };
      insertComplaint(newComplaint);
      return this.getComplaintById(newId);
    },

    async updateComplaintStatus(id, updateData, adminUser) {
      const existing = sqlite.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
      if (!existing) return null;
      const newStatus = updateData.status || existing.status;
      const now = new Date().toISOString();
      const adminNotes = updateData.adminNotes ? updateData.adminNotes : existing.admin_notes;

      if (updateData.resolutionProof) {
        const rp = updateData.resolutionProof;
        sqlite
          .prepare(`UPDATE complaints SET status = ?, updated_at = ?, admin_notes = ?, resolution_image_url = ?, resolution_at = ?, resolution_latitude = ?, resolution_longitude = ?, resolution_admin_email = ?, resolution_notes = ? WHERE id = ?`)
          .run(newStatus, now, adminNotes, rp.imageUrl || null, now, Number(rp.latitude || existing.latitude), Number(rp.longitude || existing.longitude), adminUser?.email || 'admin@civicpulse.gov', rp.notes || 'Repair inspected and finalized.', id);
      } else {
        sqlite.prepare('UPDATE complaints SET status = ?, updated_at = ?, admin_notes = ? WHERE id = ?').run(newStatus, now, adminNotes, id);
      }
      sqlite
        .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, newStatus, updateData.actionTitle || `Status changed to ${newStatus}`, updateData.comment || 'Updated by administrator', now, adminUser?.name || 'Municipal Officer');
      return this.getComplaintById(id);
    },

    async getStats(filter = {}) {
      const complaints = await this.getComplaints({ ...filter, limit: 200 });
      return computeStats(complaints);
    },

    async getShardDistribution() {
      const all = sqlite.prepare('SELECT shard_id, latitude, longitude, address FROM complaints').all();
      const counts = {};
      for (const r of all) {
        const s = r.shard_id || resolveShard({ latitude: r.latitude, longitude: r.longitude, address: r.address });
        counts[s] = (counts[s] || 0) + 1;
      }
      return Object.entries(counts).map(([shard_id, count]) => ({ shard_id, count }));
    },

    async addComplaintSupporter({ complaintId, userId, userName, evidenceImageUrl = null, comment = '' }) {
      const existing = sqlite.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId);
      if (!existing) return { error: 'Complaint not found', status: 404 };
      if (existing.user_id === userId) {
        return { error: 'You cannot upvote your own grievance.', status: 400 };
      }
      const dup = sqlite
        .prepare('SELECT id FROM complaint_supporters WHERE complaint_id = ? AND user_id = ?')
        .get(complaintId, userId);
      if (dup) {
        return { error: 'You have already confirmed and upvoted this grievance.', status: 409 };
      }

      const newCount = (Number(existing.supporter_count) || 1) + 1;
      let nextSeverity = existing.severity || 'Medium';
      if (newCount >= 5) nextSeverity = 'Critical Crisis';
      else if (newCount >= 3 && (nextSeverity === 'Low' || nextSeverity === 'Medium')) nextSeverity = 'High';
      else if (newCount >= 2 && nextSeverity === 'Low') nextSeverity = 'Medium';

      const now = new Date().toISOString();
      sqlite
        .prepare('INSERT INTO complaint_supporters (complaint_id, user_id, evidence_image_url, comment, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(complaintId, userId, evidenceImageUrl, comment || '', now);
      sqlite
        .prepare('UPDATE complaints SET supporter_count = ?, severity = ?, updated_at = ? WHERE id = ?')
        .run(newCount, nextSeverity, now, complaintId);
      sqlite
        .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          complaintId,
          existing.status,
          `Crowd Confirmation (#${newCount} Supporter)`,
          comment || (evidenceImageUrl ? 'Citizen confirmed issue with corroborating photo.' : 'Citizen confirmed and upvoted this issue.'),
          now,
          `${userName || 'Citizen'} (Supporter)`
        );
      return { complaint: await this.getComplaintById(complaintId) };
    },

    async assignComplaintWorker(complaintId, worker, adminUser) {
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const now = new Date().toISOString();
      sqlite
        .prepare("UPDATE complaints SET assigned_worker_id = ?, assigned_worker_name = ?, assigned_at = ?, status = 'Assigned', updated_at = ? WHERE id = ?")
        .run(worker.id, worker.name, now, now, complaintId);
      sqlite
        .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          complaintId,
          'Assigned',
          `Assigned to ${worker.name}`,
          `Dispatched to field engineer (${worker.email}) for on-site inspection and repair.`,
          now,
          adminUser?.name || 'Municipal Admin'
        );
      return this.getComplaintById(complaintId);
    },

    async submitWorkerResolution(complaintId, { afterImageUrl, afterLat, afterLng, distanceMeters, notes, workerUser }) {
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const now = new Date();
      const nowIso = now.toISOString();
      const dueIso = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();

      sqlite
        .prepare(
          `UPDATE complaints SET
            status = 'Pending Verification',
            updated_at = ?,
            verification_due_at = ?,
            reopen_reason = '',
            resolution_image_url = ?,
            resolution_at = ?,
            resolution_latitude = ?,
            resolution_longitude = ?,
            resolution_distance_meters = ?,
            resolution_admin_email = ?,
            resolution_notes = ?
           WHERE id = ?`
        )
        .run(
          nowIso,
          dueIso,
          afterImageUrl,
          nowIso,
          Number(afterLat),
          Number(afterLng),
          Math.round(Number(distanceMeters)),
          workerUser?.email || 'worker@civicpulse.gov',
          notes || 'On-site repair completed with geofenced proof.',
          complaintId
        );
      sqlite
        .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          complaintId,
          'Pending Verification',
          'Field Repair Submitted (Geofence Verified)',
          `Proof captured ${Math.round(Number(distanceMeters))}m from site. Awaiting citizen confirmation within 48 hours.`,
          nowIso,
          `${workerUser?.name || 'Field Worker'} (Field Worker)`
        );
      return this.getComplaintById(complaintId);
    },

    async citizenVerifyComplaint(complaintId, { action, reason = '', citizenUser }) {
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();
      if (action === 'confirm') {
        sqlite.prepare("UPDATE complaints SET status = 'Resolved', verification_due_at = NULL, updated_at = ? WHERE id = ?").run(nowIso, complaintId);
        sqlite
          .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(complaintId, 'Resolved', 'Citizen Confirmed Resolution', 'Reporter verified the After repair photo and confirmed the issue is resolved.', nowIso, `${citizenUser?.name || 'Citizen'} (Reporter)`);
      } else {
        sqlite.prepare("UPDATE complaints SET status = 'Reopened', verification_due_at = NULL, reopen_reason = ?, updated_at = ? WHERE id = ?").run(reason, nowIso, complaintId);
        sqlite
          .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(complaintId, 'Reopened', 'Reopened by Citizen', reason, nowIso, `${citizenUser?.name || 'Citizen'} (Reporter)`);
      }
      return this.getComplaintById(complaintId);
    },

    async autoResolveExpiredVerifications() {
      const nowIso = new Date().toISOString();
      const rows = sqlite
        .prepare("SELECT id, organization_id FROM complaints WHERE status = 'Pending Verification' AND verification_due_at IS NOT NULL AND verification_due_at <= ?")
        .all(nowIso);
      for (const row of rows) {
        sqlite.prepare("UPDATE complaints SET status = 'Resolved', verification_due_at = NULL, updated_at = ? WHERE id = ?").run(nowIso, row.id);
        sqlite
          .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(row.id, 'Resolved', 'Auto-Resolved (48h Verification Window Elapsed)', 'No dispute raised by citizen within 48 hours; ticket automatically closed.', nowIso, 'CivicPulse Auto-Verification Engine');
        await this.logAudit({
          organizationId: row.organization_id || 'org_gov_default',
          actorId: 'system',
          actorRole: 'system',
          action: 'AUTO_RESOLVED_48H',
          entityType: 'complaint',
          entityId: row.id,
          details: { resolvedAt: nowIso }
        });
      }
      return rows.map(r => r.id);
    },

    async createUserNotification({ userId, complaintId = null, title, message, type = 'info' }) {
      const id = 'unotif-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const createdAt = new Date().toISOString();
      sqlite
        .prepare('INSERT INTO user_notifications (id, user_id, complaint_id, title, message, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
        .run(id, userId, complaintId, title, message, type, createdAt);
      return { id, userId, complaintId, title, message, type, isRead: false, createdAt };
    },

    async getUserNotifications(userId, limit = 50) {
      return sqlite
        .prepare('SELECT * FROM user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(userId, Math.min(Number(limit) || 50, 200))
        .map(mapUserNotificationRow);
    },

    async markUserNotificationRead(id, userId) {
      sqlite.prepare('UPDATE user_notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
    },

    async markAllUserNotificationsRead(userId) {
      sqlite.prepare('UPDATE user_notifications SET is_read = 1 WHERE user_id = ?').run(userId);
    },

    async savePushSubscription(userId, subscription) {
      const id = 'push-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      sqlite
        .prepare(
          `INSERT INTO push_subscriptions (id, user_id, endpoint, keys_json, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, keys_json = excluded.keys_json`
        )
        .run(id, userId, subscription.endpoint, JSON.stringify(subscription.keys || {}), new Date().toISOString());
    },

    async getPushSubscriptions(userId) {
      return sqlite.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId).map(r => ({
        endpoint: r.endpoint,
        keys: JSON.parse(r.keys_json || '{}')
      }));
    },

    async escalateOverdueComplaints() {
      const now = new Date();
      const nowIso = now.toISOString();
      const nextDueIso = new Date(now.getTime() + 4 * 3600 * 1000).toISOString();
      const rows = sqlite
        .prepare(
          `SELECT * FROM complaints
           WHERE status NOT IN ('Resolved', 'Rejected', 'Pending Verification')
             AND escalation_level < 2
             AND sla_due_at IS NOT NULL
             AND sla_due_at <= ?`
        )
        .all(nowIso);
      const escalated = [];
      for (const row of rows) {
        const nextLevel = Math.min(2, (Number(row.escalation_level) || 0) + 1);
        const roleLabel = nextLevel === 1 ? 'Department Head' : 'Senior Municipal Commissioner';
        sqlite
          .prepare("UPDATE complaints SET status = 'Escalated', escalation_level = ?, sla_due_at = ?, updated_at = ? WHERE id = ?")
          .run(nextLevel, nextDueIso, nowIso, row.id);
        sqlite
          .prepare('INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(row.id, 'Escalated', `SLA Breached — Escalated to Level ${nextLevel}`, `Automatically escalated to ${roleLabel} due to SLA deadline breach.`, nowIso, 'CivicPulse SLA Engine');
        await this.logAudit({
          organizationId: row.organization_id || 'org_gov_default',
          actorId: 'system',
          actorRole: 'system',
          action: `SLA_ESCALATED_L${nextLevel}`,
          entityType: 'complaint',
          entityId: row.id,
          details: { level: nextLevel }
        });
        escalated.push({ id: row.id, userId: row.user_id, shardId: row.shard_id, level: nextLevel, issueTitle: row.issue_title });
      }
      return escalated;
    },

    async findOrCreateWhatsappUser(phone) {
      const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-12);
      const email = `wa-${cleanPhone}@whatsapp.civicpulse.local`;
      const existing = await this.findUserByEmail(email);
      if (existing) {
        const { passwordHash, ...safe } = existing;
        return safe;
      }
      return this.createUser({
        name: `WhatsApp Citizen (${cleanPhone.slice(-4)})`,
        email,
        phone: cleanPhone,
        ward: 'WhatsApp Intake',
        address: 'Submitted via WhatsApp Bot',
        role: 'citizen',
        authProvider: 'whatsapp',
        dpdpConsentAt: new Date().toISOString()
      });
    },

    async getWhatsappSession(phone) {
      return sqlite.prepare('SELECT * FROM whatsapp_sessions WHERE phone = ?').get(String(phone)) || null;
    },

    async upsertWhatsappSession(phone, patch = {}) {
      const existing = await this.getWhatsappSession(phone);
      const next = {
        image_url: patch.imageUrl !== undefined ? patch.imageUrl : existing?.image_url || null,
        latitude: patch.latitude !== undefined ? patch.latitude : existing?.latitude ?? null,
        longitude: patch.longitude !== undefined ? patch.longitude : existing?.longitude ?? null,
        address: patch.address !== undefined ? patch.address : existing?.address || '',
        issue_title: patch.issueTitle !== undefined ? patch.issueTitle : existing?.issue_title || ''
      };
      sqlite
        .prepare(
          `INSERT INTO whatsapp_sessions (phone, image_url, latitude, longitude, address, issue_title, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(phone) DO UPDATE SET
             image_url = excluded.image_url,
             latitude = excluded.latitude,
             longitude = excluded.longitude,
             address = excluded.address,
             issue_title = excluded.issue_title,
             updated_at = excluded.updated_at`
        )
        .run(String(phone), next.image_url, next.latitude, next.longitude, next.address, next.issue_title, new Date().toISOString());
      return this.getWhatsappSession(phone);
    },

    async deleteWhatsappSession(phone) {
      sqlite.prepare('DELETE FROM whatsapp_sessions WHERE phone = ?').run(String(phone));
    },

    async saveMediaFile({ filename, contentType = 'image/webp', dataBase64 }) {
      sqlite
        .prepare(
          `INSERT INTO media_files (filename, content_type, data_base64, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(filename) DO UPDATE SET content_type = excluded.content_type, data_base64 = excluded.data_base64`
        )
        .run(filename, contentType, dataBase64, new Date().toISOString());
    },

    async getMediaFile(filename) {
      const row = sqlite.prepare('SELECT content_type, data_base64 FROM media_files WHERE filename = ?').get(filename);
      if (!row) return null;
      return { contentType: row.content_type, dataBase64: row.data_base64 };
    },

    async getLatestLedgerBlock(shardId) {
      const r = sqlite
        .prepare('SELECT * FROM blockchain_ledger WHERE shard_id = ? ORDER BY block_index DESC LIMIT 1')
        .get(shardId);
      if (!r) return null;
      return {
        id: r.id,
        shardId: r.shard_id,
        blockIndex: Number(r.block_index),
        timestamp: r.timestamp,
        complaintId: r.complaint_id,
        eventType: r.event_type,
        actorRole: r.actor_role,
        payloadSnapshot: r.payload_snapshot,
        payloadHash: r.payload_hash,
        previousHash: r.previous_hash,
        blockHash: r.block_hash
      };
    },

    async insertLedgerBlock(block) {
      sqlite
        .prepare(
          `INSERT INTO blockchain_ledger
           (id, shard_id, block_index, timestamp, complaint_id, event_type, actor_role, payload_snapshot, payload_hash, previous_hash, block_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          block.id,
          block.shardId,
          block.blockIndex,
          block.timestamp,
          block.complaintId,
          block.eventType,
          block.actorRole,
          block.payloadSnapshot,
          block.payloadHash,
          block.previousHash,
          block.blockHash
        );
      return block;
    },

    async getLedgerBlocks({ shardId, complaintId, limit = 100, offset = 0, order = 'ASC' } = {}) {
      const where = [];
      const params = [];
      if (shardId) {
        where.push('shard_id = ?');
        params.push(shardId);
      }
      if (complaintId) {
        where.push('complaint_id = ?');
        params.push(complaintId);
      }
      const dir = String(order).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
      const orderBy = dir === 'DESC' ? 'timestamp DESC, block_index DESC' : 'shard_id ASC, block_index ASC';
      const lim = Math.min(Math.max(1, Number(limit) || 100), 10000);
      const off = Math.max(0, Number(offset) || 0);
      params.push(lim, off);
      const sql = `SELECT * FROM blockchain_ledger ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
      const rows = sqlite.prepare(sql).all(...params);
      return rows.map(r => ({
        id: r.id,
        shardId: r.shard_id,
        blockIndex: Number(r.block_index),
        timestamp: r.timestamp,
        complaintId: r.complaint_id,
        eventType: r.event_type,
        actorRole: r.actor_role,
        payloadSnapshot: r.payload_snapshot,
        payloadHash: r.payload_hash,
        previousHash: r.previous_hash,
        blockHash: r.block_hash
      }));
    },

    async close() {
      sqlite.close();
    }
  };
}
