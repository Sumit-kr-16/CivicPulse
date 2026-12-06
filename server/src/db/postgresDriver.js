import pg from 'pg';
import bcrypt from 'bcryptjs';
import { resolveShard, haversineKm } from '../../sharding.js';
import { seedUsers, seedOrganizations, loadLegacyUsers, loadLegacyComplaints } from './seedData.js';
import { mapUserRow, mapComplaintRow, mapNotificationRow, mapUserNotificationRow, mapOrganizationRow, computeStats, toIso } from './mappers.js';

export function createPostgresDb(connectionString) {
  const { Pool } = pg;
  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: Math.max(5, Number(process.env.PG_POOL_MAX) || 20),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 8000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000
  });

  pool.on('error', err => {
    console.warn('[POSTGRES POOL IDLE ERROR]', err?.message || err);
  });

  async function init() {
    await pool.query(`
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
        digilocker_verified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS otps (
        email TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        expires_at BIGINT NOT NULL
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
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        accuracy DOUBLE PRECISION DEFAULT 5,
        address TEXT NOT NULL,
        ward TEXT DEFAULT 'Central Municipal Zone',
        image_url TEXT,
        image_thumb_url TEXT,
        geotag_verified BOOLEAN NOT NULL DEFAULT TRUE,
        admin_notes TEXT DEFAULT '',
        resolution_image_url TEXT,
        resolution_at TIMESTAMPTZ,
        resolution_latitude DOUBLE PRECISION,
        resolution_longitude DOUBLE PRECISION,
        resolution_admin_email TEXT,
        resolution_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS complaint_timeline (
        id SERIAL PRIMARY KEY,
        complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        title TEXT NOT NULL,
        comment TEXT DEFAULT '',
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        actor TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_verification_logs (
        id SERIAL PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        email TEXT NOT NULL,
        provider TEXT NOT NULL,
        verification_mode TEXT NOT NULL,
        verified BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(LOWER(email));
      CREATE INDEX IF NOT EXISTS idx_complaints_user_id ON complaints(user_id);
      CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
      CREATE INDEX IF NOT EXISTS idx_timeline_complaint_id ON complaint_timeline(complaint_id);

      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS shard_id TEXT DEFAULT 'shard_west';
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS state TEXT DEFAULT '';
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS routed_office JSONB;
      CREATE INDEX IF NOT EXISTS idx_complaints_shard_status ON complaints(shard_id, status, created_at DESC);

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
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_office_notif_shard ON office_notifications(shard_id, is_read, created_at DESC);

      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'MUNICIPAL',
        shard_id TEXT NOT NULL DEFAULT 'shard_west',
        geofence_json JSONB,
        sla_overrides_json JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at BIGINT NOT NULL,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        organization_id TEXT DEFAULT 'org_gov_default',
        actor_id TEXT,
        actor_role TEXT DEFAULT 'system',
        action TEXT NOT NULL,
        entity_type TEXT DEFAULT '',
        entity_id TEXT DEFAULT '',
        details_json JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON audit_logs(organization_id, created_at DESC);

      ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT DEFAULT 'org_gov_default';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS dpdp_consent_at TIMESTAMPTZ;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS organization_id TEXT DEFAULT 'org_gov_default';
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS ai_metadata JSONB;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS supporter_count INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS assigned_worker_id TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS assigned_worker_name TEXT;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS verification_due_at TIMESTAMPTZ;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS reopen_reason TEXT DEFAULT '';
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS resolution_distance_meters INTEGER;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE complaints ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;
      ALTER TABLE office_notifications ADD COLUMN IF NOT EXISTS organization_id TEXT DEFAULT 'org_gov_default';

      CREATE TABLE IF NOT EXISTS complaint_supporters (
        id SERIAL PRIMARY KEY,
        complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        evidence_image_url TEXT,
        comment TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (complaint_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        complaint_id TEXT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT DEFAULT 'info',
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_user_notif_user ON user_notifications(user_id, is_read, created_at DESC);

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        keys_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS whatsapp_sessions (
        phone TEXT PRIMARY KEY,
        image_url TEXT,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        address TEXT DEFAULT '',
        issue_title TEXT DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS media_files (
        filename TEXT PRIMARY KEY,
        content_type TEXT NOT NULL DEFAULT 'image/webp',
        data_base64 TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
      await pool.query(
        `INSERT INTO organizations (id, name, type, shard_id, geofence_json, sla_overrides_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [org.id, org.name, org.type, org.shardId, JSON.stringify(org.geofence), JSON.stringify(org.slaOverrides), org.createdAt]
      );
    }

    const existingRows = await pool.query('SELECT id, latitude, longitude, address, shard_id FROM complaints');
    for (const r of existingRows.rows) {
      const computedShard = resolveShard({ latitude: r.latitude, longitude: r.longitude, address: r.address });
      if (r.shard_id !== computedShard) {
        await pool.query('UPDATE complaints SET shard_id = $1 WHERE id = $2', [computedShard, r.id]);
      }
    }

    for (const u of seedUsers) {
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, phone, ward, address, role, department, auth_provider, provider_id, digilocker_verified, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (email) DO NOTHING`,
        [
          u.id, u.name, u.email.toLowerCase().trim(), u.passwordHash || null,
          u.phone || '', u.ward || 'Central Municipal Zone', u.address || '',
          u.role || 'citizen', u.department || null, u.authProvider || 'local',
          u.providerId || null, Boolean(u.digilockerVerified), u.createdAt || new Date().toISOString()
        ]
      );
    }

    const userCountRes = await pool.query('SELECT COUNT(*)::int AS count FROM users');
    if (userCountRes.rows[0].count === 0) {
      for (const u of loadLegacyUsers()) {
        await pool.query(
          `INSERT INTO users (id, name, email, password_hash, phone, ward, address, role, department, auth_provider, provider_id, digilocker_verified, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (id) DO NOTHING`,
          [
            u.id, u.name, u.email.toLowerCase().trim(), u.passwordHash || null,
            u.phone || '', u.ward || 'Central Municipal Zone', u.address || '',
            u.role || 'citizen', u.department || null, u.authProvider || 'local',
            u.providerId || null, Boolean(u.digilockerVerified), u.createdAt || new Date().toISOString()
          ]
        );
      }
    }

    const compCountRes = await pool.query('SELECT COUNT(*)::int AS count FROM complaints');
    if (compCountRes.rows[0].count === 0 && process.env.DEMO_MODE !== 'false') {
      for (const c of loadLegacyComplaints()) {
        const rp = c.resolutionProof || null;
        await pool.query(
          `INSERT INTO complaints (
            id, user_id, user_name, user_email, user_phone, issue_id, issue_title,
            category, department, severity, description, status, latitude, longitude,
            accuracy, address, ward, image_url, image_thumb_url, geotag_verified,
            admin_notes, resolution_image_url, resolution_at, resolution_latitude,
            resolution_longitude, resolution_admin_email, resolution_notes, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
          ON CONFLICT (id) DO NOTHING`,
          [
            c.id, c.userId, c.userName, c.userEmail, c.userPhone || '',
            c.issueId || null, c.issueTitle, c.category || null, c.department || null,
            c.severity || 'Medium', c.description || '', c.status || 'Pending',
            Number(c.latitude), Number(c.longitude), Number(c.accuracy ?? 5),
            c.address, c.ward || 'Central Municipal Zone', c.imageUrl || null,
            c.imageThumbUrl || c.imageUrl || null, Boolean(c.geotagVerified ?? true),
            c.adminNotes || '', rp ? rp.resolvedImageUrl || null : null,
            rp ? rp.resolvedAt || null : null,
            rp && rp.resolvedLatitude != null ? Number(rp.resolvedLatitude) : null,
            rp && rp.resolvedLongitude != null ? Number(rp.resolvedLongitude) : null,
            rp ? rp.adminEmail || null : null, rp ? rp.notes || null : null,
            c.createdAt, c.updatedAt
          ]
        );
        for (const item of c.timeline || []) {
          await pool.query(
            'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
            [c.id, item.status, item.title, item.comment || '', item.timestamp, item.actor]
          );
        }
      }
    }
  }

  const ready = init().catch(err => {
    console.error('[POSTGRES INIT ERROR]', err.message);
    throw err;
  });

  return {
    ready,

    async getDatabaseInfo() {
      await ready;
      const u = await pool.query('SELECT COUNT(*)::int AS count FROM users');
      const c = await pool.query('SELECT COUNT(*)::int AS count FROM complaints');
      const l = await pool.query('SELECT COUNT(*)::int AS count FROM auth_verification_logs');
      return {
        engine: 'postgresql (supabase)',
        users: u.rows[0].count,
        complaints: c.rows[0].count,
        verificationLogs: l.rows[0].count
      };
    },

    async logAuthVerification({ userId = null, email, provider, verificationMode, verified = true }) {
      await ready;
      await pool.query(
        'INSERT INTO auth_verification_logs (user_id, email, provider, verification_mode, verified) VALUES ($1, $2, $3, $4, $5)',
        [userId, email.toLowerCase().trim(), provider, verificationMode, Boolean(verified)]
      );
    },

    async getUsers() {
      await ready;
      const res = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
      return res.rows.map(r => mapUserRow(r, true));
    },

    async getSafeUsers({ shardId, organizationId } = {}) {
      await ready;
      const res = await pool.query('SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC');
      let list = res.rows.map(r => {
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
      await ready;
      const res = await pool.query("SELECT * FROM users WHERE deleted_at IS NULL AND LOWER(role) = 'field_worker' ORDER BY name ASC");
      let list = res.rows.map(r => {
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
      const countsRes = await pool.query(
        "SELECT assigned_worker_id, COUNT(*)::int AS resolved_count FROM complaints WHERE status IN ('Pending Verification', 'Resolved') AND assigned_worker_id IS NOT NULL GROUP BY assigned_worker_id"
      );
      const countMap = new Map(countsRes.rows.map(r => [r.assigned_worker_id, r.resolved_count]));
      return list.map(w => ({ ...w, resolvedCount: countMap.get(w.id) || 0 }));
    },

    async getOrganizations() {
      await ready;
      const res = await pool.query('SELECT * FROM organizations ORDER BY created_at ASC');
      return res.rows.map(mapOrganizationRow);
    },

    async saveRefreshToken({ id, userId, tokenHash, expiresAt }) {
      await ready;
      await pool.query(
        'INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
        [id, userId, tokenHash, Number(expiresAt)]
      );
    },

    async findRefreshToken(tokenHash) {
      await ready;
      const res = await pool.query('SELECT * FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
      return res.rows[0] || null;
    },

    async revokeRefreshToken(tokenHash) {
      await ready;
      await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1', [tokenHash]);
    },

    async revokeAllUserRefreshTokens(userId) {
      await ready;
      await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    },

    async logAudit({ organizationId = 'org_gov_default', actorId = null, actorRole = 'system', action, entityType = '', entityId = '', details = {} }) {
      await ready;
      await pool.query(
        `INSERT INTO audit_logs (organization_id, actor_id, actor_role, action, entity_type, entity_id, details_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [organizationId, actorId, actorRole, action, entityType, entityId, JSON.stringify(details)]
      );
    },

    async recordDpdpConsent(userId, consentAt = new Date().toISOString()) {
      await ready;
      await pool.query(
        'UPDATE users SET dpdp_consent_at = COALESCE(dpdp_consent_at, $1) WHERE id = $2',
        [consentAt, userId]
      );
    },

    async anonymizeUserAccount(userId) {
      await ready;
      const anonymizedEmail = `deleted-${userId}@anonymized.local`;
      await pool.query(
        `UPDATE users SET
          name = 'Deleted Citizen',
          email = $1,
          password_hash = NULL,
          phone = '',
          address = 'Anonymized (DPDP Erasure)',
          provider_id = NULL,
          digilocker_verified = FALSE,
          deleted_at = NOW()
         WHERE id = $2`,
        [anonymizedEmail, userId]
      );
      await pool.query(
        `UPDATE complaints SET
          user_name = 'Deleted Citizen',
          user_email = $1,
          user_phone = ''
         WHERE user_id = $2`,
        [anonymizedEmail, userId]
      );
      await this.revokeAllUserRefreshTokens(userId);
    },

    async getAuthVerificationLogs(limit = 50) {
      await ready;
      const res = await pool.query(
        'SELECT id, user_id, email, provider, verification_mode, verified, created_at FROM auth_verification_logs ORDER BY created_at DESC LIMIT $1',
        [limit]
      );
      return res.rows.map(r => ({
        id: r.id,
        userId: r.user_id,
        email: r.email,
        provider: r.provider,
        verificationMode: r.verification_mode,
        verified: Boolean(r.verified),
        createdAt: toIso(r.created_at)
      }));
    },

    async createOfficeNotification(data) {
      await ready;
      const id = 'notif-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const createdAt = new Date().toISOString();
      await pool.query(
        `INSERT INTO office_notifications (
          id, complaint_id, shard_id, office_id, office_name, office_email,
          city, state, ward, issue_title, category, severity,
          distance_meters, bearing, channel, is_read, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, FALSE, $16)`,
        [
          id, data.complaintId, data.shardId || 'shard_west', data.officeId || '',
          data.officeName || 'Area Municipal Office', data.officeEmail || '',
          data.city || '', data.state || '', data.ward || '',
          data.issueTitle || '', data.category || '', data.severity || 'Medium',
          Math.round(Number(data.distanceMeters) || 0), data.bearing || '',
          data.channel || 'in_app+email', createdAt
        ]
      );
      return { id, ...data, isRead: false, createdAt };
    },

    async getOfficeNotifications({ shardId, limit = 50 } = {}) {
      await ready;
      const params = [];
      let where = '';
      if (shardId && shardId !== 'All') {
        params.push(shardId);
        where = 'WHERE shard_id = $1';
      }
      params.push(Math.min(Number(limit) || 50, 200));
      const res = await pool.query(
        `SELECT * FROM office_notifications ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
        params
      );
      return res.rows.map(mapNotificationRow);
    },

    async markOfficeNotificationRead(id) {
      await ready;
      await pool.query('UPDATE office_notifications SET is_read = TRUE WHERE id = $1', [id]);
    },

    async markAllOfficeNotificationsRead(shardId) {
      await ready;
      if (shardId && shardId !== 'All') {
        await pool.query('UPDATE office_notifications SET is_read = TRUE WHERE shard_id = $1', [shardId]);
      } else {
        await pool.query('UPDATE office_notifications SET is_read = TRUE');
      }
    },

    async findUserByEmail(email) {
      await ready;
      if (!email) return null;
      const res = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1', [email.trim().toLowerCase()]);
      return mapUserRow(res.rows[0], true);
    },

    async findUserByProviderId(authProvider, providerId) {
      await ready;
      if (!providerId) return null;
      const res = await pool.query(
        'SELECT * FROM users WHERE auth_provider = $1 AND LOWER(provider_id) = $2',
        [authProvider, providerId.trim().toLowerCase()]
      );
      return mapUserRow(res.rows[0], true);
    },

    async findUserById(id) {
      await ready;
      const res = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
      return mapUserRow(res.rows[0], true);
    },

    async createUser(userData) {
      await ready;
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
        createdAt: new Date().toISOString()
      };
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, phone, ward, address, role, department, auth_provider, provider_id, digilocker_verified, organization_id, dpdp_consent_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          newUser.id, newUser.name, newUser.email, newUser.passwordHash,
          newUser.phone, newUser.ward, newUser.address, newUser.role,
          newUser.department, newUser.authProvider, newUser.providerId,
          newUser.digilockerVerified, userData.organizationId || 'org_gov_default',
          userData.dpdpConsentAt || null, newUser.createdAt
        ]
      );
      const { passwordHash, ...safeUser } = newUser;
      return safeUser;
    },

    async findOrCreateOAuthUser({ email, name, phone = '', address = '', authProvider, providerId = null, digilockerVerified = false }) {
      await ready;
      const cleanEmail = email ? email.toLowerCase().trim() : '';
      let existing = cleanEmail ? await this.findUserByEmail(cleanEmail) : null;
      if (!existing && providerId) {
        const res = await pool.query(
          'SELECT * FROM users WHERE auth_provider = $1 AND provider_id = $2',
          [authProvider, providerId]
        );
        existing = mapUserRow(res.rows[0], true);
      }

      if (existing) {
        if (providerId && !existing.providerId) {
          await pool.query('UPDATE users SET provider_id = $1 WHERE id = $2', [providerId, existing.id]);
          existing.providerId = providerId;
        }
        if (digilockerVerified && !existing.digilockerVerified) {
          await pool.query('UPDATE users SET digilocker_verified = TRUE WHERE id = $1', [existing.id]);
          existing.digilockerVerified = true;
        }
        const { passwordHash, ...safeExisting } = existing;
        return { user: safeExisting, isNew: false };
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
      await ready;
      const cleanEmail = email.toLowerCase().trim();
      const hash = bcrypt.hashSync(newPassword, 10);
      const res = await pool.query(
        'UPDATE users SET password_hash = $1 WHERE LOWER(email) = $2 RETURNING *',
        [hash, cleanEmail]
      );
      return mapUserRow(res.rows[0], false);
    },

    async generateOtp(email) {
      await ready;
      const cleanEmail = email.toLowerCase().trim();
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      await pool.query(
        `INSERT INTO otps (email, code, expires_at) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at`,
        [cleanEmail, code, expiresAt]
      );
      console.log(`[OTP] Generated verification OTP for ${cleanEmail}: ${code}`);
      return code;
    },

    async verifyOtp(email, code) {
      await ready;
      const cleanEmail = email.toLowerCase().trim();
      const res = await pool.query('SELECT code, expires_at FROM otps WHERE email = $1', [cleanEmail]);
      const stored = res.rows[0];
      if (!stored) return false;
      if (Date.now() > Number(stored.expires_at)) {
        await pool.query('DELETE FROM otps WHERE email = $1', [cleanEmail]);
        return false;
      }
      if (stored.code.trim() === code.toString().trim()) {
        await pool.query('DELETE FROM otps WHERE email = $1', [cleanEmail]);
        return true;
      }
      return false;
    },

    async getComplaints(filter = {}) {
      await ready;
      const conditions = [];
      const params = [];
      let idx = 1;

      if (filter.userId) { conditions.push(`user_id = $${idx++}`); params.push(filter.userId); }
      if (filter.assignedWorkerId) { conditions.push(`assigned_worker_id = $${idx++}`); params.push(filter.assignedWorkerId); }
      if (filter.organizationId && filter.organizationId !== 'All') { conditions.push(`organization_id = $${idx++}`); params.push(filter.organizationId); }
      if (filter.shardId && filter.shardId !== 'All') { conditions.push(`shard_id = $${idx++}`); params.push(filter.shardId); }
      if (filter.lat != null && filter.lng != null && filter.radiusKm) {
        const lat = Number(filter.lat);
        const lng = Number(filter.lng);
        const rad = Number(filter.radiusKm);
        const dLat = rad / 111.0;
        const dLng = rad / (111.0 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
        conditions.push(`latitude BETWEEN $${idx} AND $${idx + 1} AND longitude BETWEEN $${idx + 2} AND $${idx + 3}`);
        params.push(lat - dLat, lat + dLat, lng - dLng, lng + dLng);
        idx += 4;
      }
      if (filter.status && filter.status !== 'All') { conditions.push(`LOWER(status) = $${idx++}`); params.push(filter.status.toLowerCase()); }
      if (filter.category && filter.category !== 'All') { conditions.push(`category = $${idx++}`); params.push(filter.category); }
      if (filter.department && filter.department !== 'All') { conditions.push(`department = $${idx++}`); params.push(filter.department); }
      if (filter.ward && filter.ward !== 'All') { conditions.push(`ward = $${idx++}`); params.push(filter.ward); }
      if (filter.search) {
        const q = `%${filter.search.toLowerCase()}%`;
        conditions.push(`(LOWER(id) LIKE $${idx} OR LOWER(issue_title) LIKE $${idx} OR LOWER(address) LIKE $${idx} OR LOWER(category) LIKE $${idx})`);
        params.push(q);
        idx++;
      }

      const limit = Math.min(Math.max(Number(filter.limit) || 50, 1), 200);
      const offset = Math.max(Number(filter.offset) || 0, 0);
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const compRes = await pool.query(
        `SELECT * FROM complaints ${whereClause} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, limit, offset]
      );
      if (compRes.rows.length === 0) return [];

      const ids = compRes.rows.map(r => r.id);
      const tlRes = await pool.query(
        'SELECT complaint_id, status, title, comment, timestamp, actor FROM complaint_timeline WHERE complaint_id = ANY($1) ORDER BY id ASC',
        [ids]
      );
      const tlMap = new Map();
      for (const t of tlRes.rows) {
        if (!tlMap.has(t.complaint_id)) tlMap.set(t.complaint_id, []);
        tlMap.get(t.complaint_id).push(t);
      }

      let mapped = compRes.rows.map(r => mapComplaintRow(r, tlMap.get(r.id) || []));
      if (filter.lat != null && filter.lng != null && filter.radiusKm) {
        const lat = Number(filter.lat);
        const lng = Number(filter.lng);
        const rad = Number(filter.radiusKm);
        mapped = mapped.filter(c => haversineKm(lat, lng, c.latitude, c.longitude) <= rad);
      }
      return mapped;
    },

    async getComplaintById(id) {
      await ready;
      const compRes = await pool.query('SELECT * FROM complaints WHERE id = $1', [id]);
      if (compRes.rows.length === 0) return null;
      const tlRes = await pool.query(
        'SELECT status, title, comment, timestamp, actor FROM complaint_timeline WHERE complaint_id = $1 ORDER BY id ASC',
        [id]
      );
      return mapComplaintRow(compRes.rows[0], tlRes.rows);
    },

    async createComplaint(data) {
      await ready;
      const newId = 'CP-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      const now = new Date();
      const nowIso = now.toISOString();
      const slaHoursMap = { 'Critical Crisis': 4, Critical: 4, High: 12, Medium: 24, Low: 48 };
      const slaHours = slaHoursMap[data.severity] || 24;
      const slaDueIso = data.slaDueAt || new Date(now.getTime() + slaHours * 3600 * 1000).toISOString();
      const shardId = data.shardId || resolveShard({ latitude: data.latitude, longitude: data.longitude, state: data.state, address: data.address });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO complaints (
            id, user_id, user_name, user_email, user_phone, issue_id, issue_title,
            category, department, severity, description, status, latitude, longitude,
            accuracy, address, ward, image_url, image_thumb_url, geotag_verified,
            admin_notes, ai_metadata, supporter_count, organization_id, shard_id, state, city, routed_office, sla_due_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)`,
          [
            newId, data.userId, data.userName, data.userEmail, data.userPhone || '',
            data.issueId || null, data.issueTitle, data.category || null, data.department || null,
            data.severity || 'Medium', data.description || '', 'Pending',
            Number(data.latitude), Number(data.longitude), Number(data.accuracy || 5),
            data.address || `${Number(data.latitude).toFixed(5)}, ${Number(data.longitude).toFixed(5)}`,
            data.ward || 'Central Municipal Zone', data.imageUrl || null,
            data.imageThumbUrl || data.imageUrl || null, Boolean(data.geotagVerified ?? true),
            '', data.aiMetadata ? JSON.stringify(data.aiMetadata) : null, 1,
            data.organizationId || 'org_gov_default', shardId, data.state || '', data.city || '',
            data.routedOffice ? JSON.stringify(data.routedOffice) : null, slaDueIso, nowIso, nowIso
          ]
        );
        await client.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [newId, 'Submitted', 'Grievance Registered', 'Citizen logged issue with geotagged evidence and coordinates.', nowIso, `${data.userName} (Citizen)`]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return this.getComplaintById(newId);
    },

    async updateComplaintStatus(id, updateData, adminUser) {
      await ready;
      const existingRes = await pool.query('SELECT * FROM complaints WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) return null;
      const existing = existingRes.rows[0];

      const newStatus = updateData.status || existing.status;
      const now = new Date().toISOString();
      const adminNotes = updateData.adminNotes ? updateData.adminNotes : existing.admin_notes;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (updateData.resolutionProof) {
          const rp = updateData.resolutionProof;
          await client.query(
            `UPDATE complaints SET
              status = $1, updated_at = $2, admin_notes = $3,
              resolution_image_url = $4, resolution_at = $5,
              resolution_latitude = $6, resolution_longitude = $7,
              resolution_admin_email = $8, resolution_notes = $9
             WHERE id = $10`,
            [
              newStatus, now, adminNotes, rp.imageUrl || null, now,
              Number(rp.latitude || existing.latitude), Number(rp.longitude || existing.longitude),
              adminUser?.email || 'admin@civicpulse.gov', rp.notes || 'Repair inspected and finalized.', id
            ]
          );
        } else {
          await client.query(
            'UPDATE complaints SET status = $1, updated_at = $2, admin_notes = $3 WHERE id = $4',
            [newStatus, now, adminNotes, id]
          );
        }

        await client.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [id, newStatus, updateData.actionTitle || `Status changed to ${newStatus}`, updateData.comment || 'Updated by administrator', now, adminUser?.name || 'Municipal Officer']
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return this.getComplaintById(id);
    },

    async getStats(filter = {}) {
      const complaints = await this.getComplaints({ ...filter, limit: 200 });
      return computeStats(complaints);
    },

    async getShardDistribution() {
      await ready;
      const res = await pool.query('SELECT shard_id, COUNT(*)::int AS count FROM complaints GROUP BY shard_id');
      return res.rows;
    },

    async addComplaintSupporter({ complaintId, userId, userName, evidenceImageUrl = null, comment = '' }) {
      await ready;
      const compRes = await pool.query('SELECT * FROM complaints WHERE id = $1', [complaintId]);
      if (compRes.rows.length === 0) return { error: 'Complaint not found', status: 404 };
      const existing = compRes.rows[0];

      if (existing.user_id === userId) {
        return { error: 'You cannot upvote your own grievance.', status: 400 };
      }

      const dupRes = await pool.query(
        'SELECT id FROM complaint_supporters WHERE complaint_id = $1 AND user_id = $2',
        [complaintId, userId]
      );
      if (dupRes.rows.length > 0) {
        return { error: 'You have already confirmed and upvoted this grievance.', status: 409 };
      }

      const newCount = (Number(existing.supporter_count) || 1) + 1;
      let nextSeverity = existing.severity || 'Medium';
      if (newCount >= 5) nextSeverity = 'Critical Crisis';
      else if (newCount >= 3 && (nextSeverity === 'Low' || nextSeverity === 'Medium')) nextSeverity = 'High';
      else if (newCount >= 2 && nextSeverity === 'Low') nextSeverity = 'Medium';

      const now = new Date().toISOString();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'INSERT INTO complaint_supporters (complaint_id, user_id, evidence_image_url, comment) VALUES ($1, $2, $3, $4)',
          [complaintId, userId, evidenceImageUrl, comment || '']
        );
        await client.query(
          'UPDATE complaints SET supporter_count = $1, severity = $2, updated_at = $3 WHERE id = $4',
          [newCount, nextSeverity, now, complaintId]
        );
        await client.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1, $2, $3, $4, $5, $6)',
          [
            complaintId,
            existing.status,
            `Crowd Confirmation (#${newCount} Supporter)`,
            comment || (evidenceImageUrl ? 'Citizen confirmed issue with corroborating photo.' : 'Citizen confirmed and upvoted this issue.'),
            now,
            `${userName || 'Citizen'} (Supporter)`
          ]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return { complaint: await this.getComplaintById(complaintId) };
    },

    async assignComplaintWorker(complaintId, worker, adminUser) {
      await ready;
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const now = new Date().toISOString();
      await pool.query(
        `UPDATE complaints SET assigned_worker_id = $1, assigned_worker_name = $2, assigned_at = $3, status = 'Assigned', updated_at = $3 WHERE id = $4`,
        [worker.id, worker.name, now, complaintId]
      );
      await pool.query(
        'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
        [
          complaintId,
          'Assigned',
          `Assigned to ${worker.name}`,
          `Dispatched to field engineer (${worker.email}) for on-site inspection and repair.`,
          now,
          adminUser?.name || 'Municipal Admin'
        ]
      );
      return this.getComplaintById(complaintId);
    },

    async submitWorkerResolution(complaintId, { afterImageUrl, afterLat, afterLng, distanceMeters, notes, workerUser }) {
      await ready;
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const now = new Date();
      const nowIso = now.toISOString();
      const dueIso = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();

      await pool.query(
        `UPDATE complaints SET
          status = 'Pending Verification',
          updated_at = $1,
          verification_due_at = $2,
          reopen_reason = '',
          resolution_image_url = $3,
          resolution_at = $1,
          resolution_latitude = $4,
          resolution_longitude = $5,
          resolution_distance_meters = $6,
          resolution_admin_email = $7,
          resolution_notes = $8
         WHERE id = $9`,
        [
          nowIso,
          dueIso,
          afterImageUrl,
          Number(afterLat),
          Number(afterLng),
          Math.round(Number(distanceMeters)),
          workerUser?.email || 'worker@civicpulse.gov',
          notes || 'On-site repair completed with geofenced proof.',
          complaintId
        ]
      );
      await pool.query(
        'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
        [
          complaintId,
          'Pending Verification',
          'Field Repair Submitted (Geofence Verified)',
          `Proof captured ${Math.round(Number(distanceMeters))}m from site. Awaiting citizen confirmation within 48 hours.`,
          nowIso,
          `${workerUser?.name || 'Field Worker'} (Field Worker)`
        ]
      );
      return this.getComplaintById(complaintId);
    },

    async citizenVerifyComplaint(complaintId, { action, reason = '', citizenUser }) {
      await ready;
      const existing = await this.getComplaintById(complaintId);
      if (!existing) return null;
      const nowIso = new Date().toISOString();
      if (action === 'confirm') {
        await pool.query(
          "UPDATE complaints SET status = 'Resolved', verification_due_at = NULL, updated_at = $1 WHERE id = $2",
          [nowIso, complaintId]
        );
        await pool.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [
            complaintId,
            'Resolved',
            'Citizen Confirmed Resolution',
            'Reporter verified the After repair photo and confirmed the issue is resolved.',
            nowIso,
            `${citizenUser?.name || 'Citizen'} (Reporter)`
          ]
        );
      } else {
        await pool.query(
          "UPDATE complaints SET status = 'Reopened', verification_due_at = NULL, reopen_reason = $1, updated_at = $2 WHERE id = $3",
          [reason, nowIso, complaintId]
        );
        await pool.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [
            complaintId,
            'Reopened',
            'Reopened by Citizen',
            reason,
            nowIso,
            `${citizenUser?.name || 'Citizen'} (Reporter)`
          ]
        );
      }
      return this.getComplaintById(complaintId);
    },

    async autoResolveExpiredVerifications() {
      await ready;
      const nowIso = new Date().toISOString();
      const res = await pool.query(
        "SELECT id, organization_id FROM complaints WHERE status = 'Pending Verification' AND verification_due_at IS NOT NULL AND verification_due_at <= $1",
        [nowIso]
      );
      for (const row of res.rows) {
        await pool.query(
          "UPDATE complaints SET status = 'Resolved', verification_due_at = NULL, updated_at = $1 WHERE id = $2",
          [nowIso, row.id]
        );
        await pool.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [
            row.id,
            'Resolved',
            'Auto-Resolved (48h Verification Window Elapsed)',
            'No dispute raised by citizen within 48 hours; ticket automatically closed.',
            nowIso,
            'CivicPulse Auto-Verification Engine'
          ]
        );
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
      return res.rows.map(r => r.id);
    },

    async createUserNotification({ userId, complaintId = null, title, message, type = 'info' }) {
      await ready;
      const id = 'unotif-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const createdAt = new Date().toISOString();
      await pool.query(
        'INSERT INTO user_notifications (id, user_id, complaint_id, title, message, type, is_read, created_at) VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)',
        [id, userId, complaintId, title, message, type, createdAt]
      );
      return { id, userId, complaintId, title, message, type, isRead: false, createdAt };
    },

    async getUserNotifications(userId, limit = 50) {
      await ready;
      const sql = 'SELECT * FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2';
      const params = [userId, Math.min(Number(limit) || 50, 200)];
      let res;
      try {
        res = await pool.query(sql, params);
      } catch (err) {
        if (/Connection terminated|ECONNRESET|timeout/i.test(String(err?.message || ''))) {
          await new Promise(r => setTimeout(r, 250));
          res = await pool.query(sql, params);
        } else {
          throw err;
        }
      }
      return res.rows.map(mapUserNotificationRow);
    },

    async markUserNotificationRead(id, userId) {
      await ready;
      await pool.query('UPDATE user_notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [id, userId]);
    },

    async markAllUserNotificationsRead(userId) {
      await ready;
      await pool.query('UPDATE user_notifications SET is_read = TRUE WHERE user_id = $1', [userId]);
    },

    async savePushSubscription(userId, subscription) {
      await ready;
      const id = 'push-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await pool.query(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, keys_json)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys_json = EXCLUDED.keys_json`,
        [id, userId, subscription.endpoint, JSON.stringify(subscription.keys || {})]
      );
    },

    async getPushSubscriptions(userId) {
      await ready;
      const res = await pool.query('SELECT * FROM push_subscriptions WHERE user_id = $1', [userId]);
      return res.rows.map(r => ({
        endpoint: r.endpoint,
        keys: typeof r.keys_json === 'string' ? JSON.parse(r.keys_json) : r.keys_json
      }));
    },

    async escalateOverdueComplaints() {
      await ready;
      const now = new Date();
      const nowIso = now.toISOString();
      const nextDueIso = new Date(now.getTime() + 4 * 3600 * 1000).toISOString();
      const res = await pool.query(
        `SELECT * FROM complaints
         WHERE status NOT IN ('Resolved', 'Rejected', 'Pending Verification')
           AND escalation_level < 2
           AND sla_due_at IS NOT NULL
           AND sla_due_at <= $1`,
        [nowIso]
      );
      const escalated = [];
      for (const row of res.rows) {
        const nextLevel = Math.min(2, (Number(row.escalation_level) || 0) + 1);
        const roleLabel = nextLevel === 1 ? 'Department Head' : 'Senior Municipal Commissioner';
        await pool.query(
          "UPDATE complaints SET status = 'Escalated', escalation_level = $1, sla_due_at = $2, updated_at = $3 WHERE id = $4",
          [nextLevel, nextDueIso, nowIso, row.id]
        );
        await pool.query(
          'INSERT INTO complaint_timeline (complaint_id, status, title, comment, timestamp, actor) VALUES ($1,$2,$3,$4,$5,$6)',
          [
            row.id,
            'Escalated',
            `SLA Breached — Escalated to Level ${nextLevel}`,
            `Automatically escalated to ${roleLabel} due to SLA deadline breach.`,
            nowIso,
            'CivicPulse SLA Engine'
          ]
        );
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
      await ready;
      const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-12);
      const email = `wa-${cleanPhone}@whatsapp.civicpulse.local`;
      let existing = await this.findUserByEmail(email);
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
      await ready;
      const res = await pool.query('SELECT * FROM whatsapp_sessions WHERE phone = $1', [String(phone)]);
      return res.rows[0] || null;
    },

    async upsertWhatsappSession(phone, patch = {}) {
      await ready;
      const existing = await this.getWhatsappSession(phone);
      const next = {
        image_url: patch.imageUrl !== undefined ? patch.imageUrl : existing?.image_url || null,
        latitude: patch.latitude !== undefined ? patch.latitude : existing?.latitude ?? null,
        longitude: patch.longitude !== undefined ? patch.longitude : existing?.longitude ?? null,
        address: patch.address !== undefined ? patch.address : existing?.address || '',
        issue_title: patch.issueTitle !== undefined ? patch.issueTitle : existing?.issue_title || ''
      };
      await pool.query(
        `INSERT INTO whatsapp_sessions (phone, image_url, latitude, longitude, address, issue_title, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (phone) DO UPDATE SET
           image_url = EXCLUDED.image_url,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           address = EXCLUDED.address,
           issue_title = EXCLUDED.issue_title,
           updated_at = NOW()`,
        [String(phone), next.image_url, next.latitude, next.longitude, next.address, next.issue_title]
      );
      return this.getWhatsappSession(phone);
    },

    async deleteWhatsappSession(phone) {
      await ready;
      await pool.query('DELETE FROM whatsapp_sessions WHERE phone = $1', [String(phone)]);
    },

    async saveMediaFile({ filename, contentType = 'image/webp', dataBase64 }) {
      await ready;
      await pool.query(
        `INSERT INTO media_files (filename, content_type, data_base64)
         VALUES ($1, $2, $3)
         ON CONFLICT (filename) DO UPDATE SET content_type = EXCLUDED.content_type, data_base64 = EXCLUDED.data_base64`,
        [filename, contentType, dataBase64]
      );
    },

    async getMediaFile(filename) {
      await ready;
      const res = await pool.query('SELECT content_type, data_base64 FROM media_files WHERE filename = $1', [filename]);
      if (!res.rows[0]) return null;
      return { contentType: res.rows[0].content_type, dataBase64: res.rows[0].data_base64 };
    },

    async getLatestLedgerBlock(shardId) {
      await ready;
      const res = await pool.query(
        'SELECT * FROM blockchain_ledger WHERE shard_id = $1 ORDER BY block_index DESC LIMIT 1',
        [shardId]
      );
      const r = res.rows[0];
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
      await ready;
      await pool.query(
        `INSERT INTO blockchain_ledger
         (id, shard_id, block_index, timestamp, complaint_id, event_type, actor_role, payload_snapshot, payload_hash, previous_hash, block_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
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
        ]
      );
      return block;
    },

    async getLedgerBlocks({ shardId, complaintId, limit = 100, offset = 0, order = 'ASC' } = {}) {
      await ready;
      const where = [];
      const params = [];
      if (shardId) {
        params.push(shardId);
        where.push(`shard_id = $${params.length}`);
      }
      if (complaintId) {
        params.push(complaintId);
        where.push(`complaint_id = $${params.length}`);
      }
      const dir = String(order).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
      const orderBy = dir === 'DESC' ? 'timestamp DESC, block_index DESC' : 'shard_id ASC, block_index ASC';
      const lim = Math.min(Math.max(1, Number(limit) || 100), 10000);
      const off = Math.max(0, Number(offset) || 0);
      params.push(lim, off);
      const sql = `SELECT * FROM blockchain_ledger ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy} LIMIT $${params.length - 1} OFFSET $${params.length}`;
      const res = await pool.query(sql, params);
      return res.rows.map(r => ({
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
      await pool.end();
    }
  };
}
