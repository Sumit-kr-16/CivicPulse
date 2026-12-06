import { Router } from 'express';
import { latLngToCell } from 'h3-js';
import { db } from '../db/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { getSystemMetricsSnapshot, cacheMiddleware } from '../middleware/systemDesign.js';
import { runSlaSweepOnce } from '../jobs/slaWorker.js';
import { getTaskQueueStats } from '../jobs/taskQueue.js';
import { appendBlock } from '../services/blockchainService.js';
import { invalidateCache } from '../middleware/systemDesign.js';

const router = Router();

router.get('/system-metrics', requireAdmin, async (req, res) => {
  const database = await db.getDatabaseInfo();
  const shards = await db.getShardDistribution();
  res.json({
    ...getSystemMetricsSnapshot(),
    taskQueue: getTaskQueueStats(),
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
  for (const resolvedId of resolvedIds) {
    const comp = await db.getComplaintById(resolvedId);
    if (comp) {
      await appendBlock(db, {
        shardId: comp.shardId || 'shard_west',
        complaintId: comp.id,
        eventType: 'RESOLVED',
        actorRole: 'ADMIN',
        data: {
          status: comp.status,
          auto_resolved_48h: true
        }
      });
    }
  }
  if (resolvedIds.length > 0) {
    invalidateCache(['/api/complaints', '/api/stats', '/api/admin/analytics']);
  }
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

router.get('/analytics', requireAdmin, cacheMiddleware(20), async (req, res) => {
  const { shardId } = req.query;
  const complaints = await db.getComplaints({ shardId, limit: 1000 });
  const total = complaints.length;
  const resolved = complaints.filter(c => c.status === 'Resolved');
  const pending = complaints.filter(c => ['Pending', 'Reopened'].includes(c.status)).length;
  const inProgress = complaints.filter(c => ['Assigned', 'In Progress', 'Escalated'].includes(c.status)).length;
  const pendingVerification = complaints.filter(c => c.status === 'Pending Verification').length;
  const slaBreached = complaints.filter(c => Number(c.escalationLevel || 0) > 0).length;

  let resolutionHoursSum = 0;
  let resolutionHoursCount = 0;
  for (const c of resolved) {
    const startMs = Date.parse(c.createdAt || '');
    const endMs = Date.parse(c.resolvedAt || c.updatedAt || '');
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      resolutionHoursSum += (endMs - startMs) / (1000 * 60 * 60);
      resolutionHoursCount += 1;
    }
  }

  const catMap = new Map();
  const wardMap = new Map();
  const sevMap = { Low: 0, Medium: 0, High: 0, 'Critical Crisis': 0 };
  const hotspotMap = new Map();
  const workerMap = new Map();

  for (const c of complaints) {
    const cat = c.category || 'General Municipal';
    const curCat = catMap.get(cat) || { name: cat, total: 0, resolved: 0 };
    curCat.total += 1;
    if (c.status === 'Resolved') curCat.resolved += 1;
    catMap.set(cat, curCat);

    const ward = c.ward || 'Unassigned Ward';
    wardMap.set(ward, (wardMap.get(ward) || 0) + 1);

    const sev = c.severity || 'Medium';
    sevMap[sev] = (sevMap[sev] || 0) + 1;

    const lat = Number(c.latitude);
    const lng = Number(c.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      try {
        const h3Cell = latLngToCell(lat, lng, 9);
        const hKey = `${h3Cell}::${cat}`;
        const curH = hotspotMap.get(hKey) || {
          h3Cell,
          category: cat,
          ward: c.ward || '',
          city: c.city || '',
          count: 0
        };
        curH.count += 1;
        hotspotMap.set(hKey, curH);
      } catch {
        // ignore invalid coords
      }
    }

    if (c.assignedWorkerId || c.assignedWorkerName) {
      const wKey = c.assignedWorkerId || c.assignedWorkerName;
      const curW = workerMap.get(wKey) || {
        workerId: c.assignedWorkerId || wKey,
        workerName: c.assignedWorkerName || 'Field Engineer',
        assigned: 0,
        resolved: 0,
        slaBreached: 0
      };
      curW.assigned += 1;
      if (c.status === 'Resolved') curW.resolved += 1;
      if (Number(c.escalationLevel || 0) > 0) curW.slaBreached += 1;
      workerMap.set(wKey, curW);
    }
  }

  const repeatHotspots = Array.from(hotspotMap.values())
    .filter(h => h.count >= 2)
    .map(h => ({ ...h, needsPermanentFix: h.count >= 3 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const workerScorecard = Array.from(workerMap.values())
    .map(w => ({
      ...w,
      resolutionRatePct: w.assigned > 0 ? Math.round((w.resolved / w.assigned) * 100) : 0
    }))
    .sort((a, b) => b.assigned - a.assigned);

  res.json({
    total,
    resolved: resolved.length,
    pending,
    inProgress,
    pendingVerification,
    slaBreached,
    slaBreachRatePct: total > 0 ? Math.round((slaBreached / total) * 100) : 0,
    resolutionRatePct: total > 0 ? Math.round((resolved.length / total) * 100) : 0,
    avgResolutionHours: resolutionHoursCount > 0 ? Math.round((resolutionHoursSum / resolutionHoursCount) * 10) / 10 : null,
    byCategory: Array.from(catMap.values()).sort((a, b) => b.total - a.total),
    byWard: Array.from(wardMap.entries())
      .map(([name, count]) => ({ name, total: count }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8),
    bySeverity: sevMap,
    repeatHotspots,
    workerScorecard
  });
});

function csvEscape(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

router.get('/export-csv', requireAdmin, async (req, res) => {
  const { shardId, status } = req.query;
  const complaints = await db.getComplaints({ shardId, status, limit: 2000 });
  const headers = [
    'Ticket ID',
    'Title',
    'Category',
    'Department',
    'Severity',
    'Status',
    'Ward',
    'City',
    'State',
    'Address',
    'Latitude',
    'Longitude',
    'Supporters',
    'AI Engine',
    'AI Detected Class',
    'Routed Office',
    'Created At',
    'Resolved At'
  ];

  const rows = [headers.join(',')];
  for (const c of complaints) {
    rows.push(
      [
        c.id,
        c.issueTitle,
        c.category,
        c.department,
        c.severity,
        c.status,
        c.ward,
        c.city,
        c.state,
        c.address,
        c.latitude,
        c.longitude,
        c.supporterCount || 1,
        c.aiMetadata?.engine || '',
        c.aiMetadata?.detectedClass || '',
        c.routedOffice?.name || '',
        c.createdAt || '',
        c.resolvedAt || ''
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="civicpulse-audit-report.csv"');
  res.send(rows.join('\n'));
});

export default router;
