import { Router } from 'express';
import { db } from '../db/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { getSystemMetricsSnapshot } from '../middleware/systemDesign.js';
import { runSlaSweepOnce } from '../jobs/slaWorker.js';

const router = Router();

router.get('/system-metrics', requireAdmin, async (req, res) => {
  const database = await db.getDatabaseInfo();
  const shards = await db.getShardDistribution();
  res.json({
    ...getSystemMetricsSnapshot(),
    database,
    shards
  });
});

router.get('/users', requireAdmin, async (req, res) => {
  const { shardId } = req.query;
  const users = await db.getSafeUsers({ shardId });
  res.json(users);
});

router.get('/workers', requireAdmin, async (req, res) => {
  const { shardId, organizationId } = req.query;
  const workers = await db.getWorkers({ shardId, organizationId });
  res.json(workers);
});

router.post('/auto-resolve-expired', requireAdmin, async (req, res) => {
  const resolvedIds = await db.autoResolveExpiredVerifications();
  res.json({ ok: true, resolvedCount: resolvedIds.length, resolvedIds });
});

router.post('/run-sla-sweep', requireAdmin, async (req, res) => {
  const result = await runSlaSweepOnce();
  res.json({ ok: true, ...result });
});

router.get('/notifications', requireAdmin, async (req, res) => {
  const { shardId } = req.query;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const notifications = await db.getOfficeNotifications({ shardId, limit });
  const unreadCount = notifications.filter(n => !n.isRead).length;
  res.json({ notifications, unreadCount });
});

router.patch('/notifications/:id/read', requireAdmin, async (req, res) => {
  await db.markOfficeNotificationRead(req.params.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', requireAdmin, async (req, res) => {
  await db.markAllOfficeNotificationsRead(req.body?.shardId);
  res.json({ ok: true });
});

router.get('/verification-logs', requireAdmin, async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const logs = await db.getAuthVerificationLogs(limit);
  res.json(logs);
});

export default router;
