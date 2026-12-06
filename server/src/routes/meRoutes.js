import { Router } from 'express';
import { db } from '../db/index.js';
import { authenticateToken, clearRefreshTokenCookie } from '../middleware/auth.js';
import { asyncHandler, wrapRouterAsync } from '../middleware/validate.js';

const router = Router();

// DPDP Act 2023: Citizen Personal Data Export
router.get('/data-export', authenticateToken, async (req, res) => {
  const user = await db.findUserById(req.user.id);
  if (!user || user.deletedAt) {
    return res.status(404).json({ error: 'Account not found or already deleted' });
  }
  const { passwordHash, ...safeUser } = user;
  const complaints = await db.getComplaints({ userId: user.id, limit: 200 });

  await db.logAudit({
    organizationId: user.organizationId || 'org_gov_default',
    actorId: user.id,
    actorRole: user.role,
    action: 'DPDP_DATA_EXPORT',
    entityType: 'user',
    entityId: user.id,
    details: { complaintCount: complaints.length }
  });

  res.json({
    exportedAt: new Date().toISOString(),
    dpdpActCompliance: 'Digital Personal Data Protection Act, 2023',
    profile: safeUser,
    complaints
  });
});

// DPDP Act 2023: Account Deletion & PII Anonymization (preserves anonymized civic stats)
router.delete('/account', authenticateToken, async (req, res) => {
  const user = await db.findUserById(req.user.id);
  if (!user || user.deletedAt) {
    return res.status(404).json({ error: 'Account not found or already deleted' });
  }

  await db.anonymizeUserAccount(user.id);
  await db.logAudit({
    organizationId: user.organizationId || 'org_gov_default',
    actorId: user.id,
    actorRole: user.role,
    action: 'DPDP_ACCOUNT_DELETED',
    entityType: 'user',
    entityId: user.id,
    details: { anonymized: true }
  });

  clearRefreshTokenCookie(res);
  res.json({
    ok: true,
    message: 'Your personal data has been anonymized and your account has been deactivated.'
  });
});

// Unified In-App Notifications & Web Push Subscription
router.get('/notifications', authenticateToken, asyncHandler(async (req, res) => {
  const notifications = await db.getUserNotifications(req.user.id, req.query.limit || 50);
  const unreadCount = notifications.filter(n => !n.isRead).length;
  res.json({ notifications, unreadCount });
}));

router.patch('/notifications/:id/read', authenticateToken, async (req, res) => {
  await db.markUserNotificationRead(req.params.id, req.user.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', authenticateToken, async (req, res) => {
  await db.markAllUserNotificationsRead(req.user.id);
  res.json({ ok: true });
});

router.post('/push-subscribe', authenticateToken, async (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint) {
    return res.status(400).json({ error: 'Valid push subscription endpoint is required' });
  }
  await db.savePushSubscription(req.user.id, sub);
  res.json({ ok: true });
});

export default wrapRouterAsync(router);
