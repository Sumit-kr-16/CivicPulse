const CONCURRENCY = Math.max(1, Number(process.env.JOB_CONCURRENCY) || 4);
const queue = [];
let activeCount = 0;

async function drainQueue() {
  while (activeCount < CONCURRENCY && queue.length > 0) {
    const job = queue.shift();
    activeCount += 1;
    Promise.resolve()
      .then(() => job.fn())
      .catch(err => {
        if (job.attemptsLeft > 0) {
          job.attemptsLeft -= 1;
          setTimeout(() => {
            queue.push(job);
            drainQueue();
          }, job.retryDelayMs);
        } else {
          console.error(`[TASK QUEUE] Job "${job.name}" failed:`, err?.message || err);
        }
      })
      .finally(() => {
        activeCount -= 1;
        drainQueue();
      });
  }
}

/**
 * Enqueue a non-blocking background job (e.g., emails, office alerts, audit sync)
 * so API HTTP responses return immediately without waiting on downstream I/O.
 */
export function enqueueBackgroundJob(name, fn, { retries = 2, retryDelayMs = 1000 } = {}) {
  if (process.env.NODE_ENV === 'test') {
    // Run deterministically in tests without unhandled async leakage
    return Promise.resolve()
      .then(fn)
      .catch(err => console.warn(`[TASK QUEUE TEST] ${name}:`, err?.message || err));
  }
  queue.push({ name, fn, attemptsLeft: retries, retryDelayMs });
  drainQueue();
}

export function getTaskQueueStats() {
  return {
    queued: queue.length,
    active: activeCount,
    concurrency: CONCURRENCY
  };
}
