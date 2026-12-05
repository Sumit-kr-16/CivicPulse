import { db } from '../db/index.js';
import { startSlaWorker, runSlaSweepOnce } from './slaWorker.js';

/**
 * Standalone Worker Node entrypoint for distributed deployments.
 * Run API replicas with RUN_WORKERS=false and run this on a dedicated worker node:
 *   node server/src/jobs/workerRunner.js
 */
async function main() {
  await db.ready;
  console.log('[WORKER NODE] Connected to database. Starting SLA & background sweep...');
  await runSlaSweepOnce().catch(err => console.error('[WORKER NODE] Initial sweep error:', err.message));
  startSlaWorker();
}

main().catch(err => {
  console.error('[WORKER NODE] Fatal startup error:', err);
  process.exit(1);
});
