import cron from 'node-cron';
import { db } from '../db/index.js';
import { invalidateCache } from '../middleware/systemDesign.js';
import { notifyUser } from '../services/notificationService.js';
import { appendBlock } from '../services/blockchainService.js';

let scheduledTask = null;

export async function runSlaSweepOnce() {
  const escalated = await db.escalateOverdueComplaints();
  for (const item of escalated) {
    const comp = await db.getComplaintById(item.id);
    if (comp) {
      await appendBlock(db, {
        shardId: comp.shardId || 'shard_west',
        complaintId: comp.id,
        eventType: 'SLA_ESCALATED',
        actorRole: 'SYSTEM',
        data: {
          escalation_level: item.level,
          status: comp.status
        }
      });
    }
    await notifyUser({
      userId: item.userId,
      complaintId: item.id,
      title: `SLA Escalated (Level ${item.level})`,
      message: `${item.id} (${item.issueTitle}) breached SLA and was escalated to Level ${item.level}.`,
      type: 'warning'
    });
  }

  const autoResolvedIds = await db.autoResolveExpiredVerifications();
  for (const resolvedId of autoResolvedIds) {
    const comp = await db.getComplaintById(resolvedId);
    if (comp) {
      await appendBlock(db, {
        shardId: comp.shardId || 'shard_west',
        complaintId: comp.id,
        eventType: 'RESOLVED',
        actorRole: 'SYSTEM',
        data: {
          status: comp.status,
          auto_resolved_48h: true
        }
      });
    }
  }
  if (escalated.length > 0 || autoResolvedIds.length > 0) {
    invalidateCache(['/api/complaints', '/api/stats']);
  }

  return {
    escalatedCount: escalated.length,
    escalatedIds: escalated.map(e => e.id),
    autoResolvedCount: autoResolvedIds.length,
    autoResolvedIds,
    sweptAt: new Date().toISOString()
  };
}

export function startSlaWorker() {
  if (process.env.NODE_ENV === 'test' || scheduledTask) return null;
  scheduledTask = cron.schedule('*/5 * * * *', () => {
    runSlaSweepOnce().catch(err => console.error('[SLA WORKER ERROR]', err.message));
  });
  console.log('[SLA WORKER] Scheduled every 5 minutes (Escalation + 48h Auto-Resolve)');
  return scheduledTask;
}
