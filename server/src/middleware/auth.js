import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { JWT_SECRET, JWT_REFRESH_SECRET } from '../config/env.js';
import { db } from '../db/index.js';

export const REFRESH_COOKIE_NAME = 'civicpulse_refresh';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function normalizeRole(role) {
  const r = (role || 'citizen').toUpperCase().replace(/[\s-]+/g, '_');
  if (r === 'ADMIN') return 'SUPER_ADMIN';
  if (r === 'CITIZEN') return 'CITIZEN';
  if (r === 'FIELD_WORKER') return 'FIELD_WORKER';
  return r;
}

export function issueJwtForUser(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      rbacRole: normalizeRole(user.role),
      organizationId: user.organizationId || 'org_gov_default'
    },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function issueRefreshTokenCookie(res, user) {
  const tokenId = 'rt-' + crypto.randomBytes(12).toString('hex');
  const refreshToken = jwt.sign(
    { id: user.id, tid: tokenId },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  const tokenHash = hashRefreshToken(refreshToken);
  await db.saveRefreshToken({
    id: tokenId,
    userId: user.id,
    tokenHash,
    expiresAt: Date.now() + REFRESH_TTL_MS
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth',
    maxAge: REFRESH_TTL_MS
  });
  return refreshToken;
}

export function clearRefreshTokenCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth'
  });
}

export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(401).json({ error: 'Invalid or expired access token' });
    req.user = user;
    next();
  });
}

export function requireRole(allowedRoles = []) {
  const normalizedAllowed = allowedRoles.map(r => normalizeRole(r));
  return (req, res, next) => {
    authenticateToken(req, res, () => {
      const userRole = normalizeRole(req.user.rbacRole || req.user.role);
      if (!normalizedAllowed.includes(userRole)) {
        return res.status(403).json({ error: 'Insufficient role permissions for this resource' });
      }
      next();
    });
  };
}

export const requireAdmin = requireRole(['DEPT_ADMIN', 'SUPER_ADMIN']);
