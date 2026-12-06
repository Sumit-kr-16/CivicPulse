import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { SERVER_ROOT } from '../config/env.js';

export const YOLO_MODEL_PATH =
  process.env.YOLO_MODEL_PATH || path.join(SERVER_ROOT, 'models', 'civic_10cls_best.pt');
const PYTHON_BIN = process.env.PYTHON_BIN || 'python';
const YOLO_CONF = Math.max(0.05, Math.min(0.95, Number(process.env.YOLO_CONF_THRESHOLD) || 0.45));
const WORKER_SCRIPT = path.join(SERVER_ROOT, 'scripts', 'yolo_worker.py');

export const YOLO_CLASS_MAPPING = {
  'Damaged Road issues': {
    category: 'Roads & Footpaths',
    severity: 'High',
    issueHint: 'Damaged Road Surface / Cracks',
    canonicalIssueIds: ['rd-006', 'rd-007', 'rd-008', 'rd-014']
  },
  'Pothole Issues': {
    category: 'Roads & Footpaths',
    severity: 'High',
    issueHint: 'Pothole on Main Arterial Road',
    canonicalIssueIds: ['rd-001', 'rd-002', 'rd-003']
  },
  'Illegal Parking Issues': {
    category: 'Traffic & Road Safety',
    severity: 'Medium',
    issueHint: 'Commercial Trucks Parked Illegally in Residential Zone',
    canonicalIssueIds: ['tr-004', 'tr-006', 'tr-007']
  },
  'Broken Road Sign Issues': {
    category: 'Traffic & Road Safety',
    severity: 'High',
    issueHint: 'Broken / Knocked Down Traffic Direction Signboard',
    canonicalIssueIds: ['tr-003', 'tr-009']
  },
  'Fallen trees': {
    category: 'Parks, Gardens & Trees',
    severity: 'High',
    issueHint: 'Fallen Tree Branch Obstructing Road or Walkway',
    canonicalIssueIds: ['pk-001', 'pk-002']
  },
  'Littering/Garbage on Public Places': {
    category: 'Solid Waste & Sanitation',
    severity: 'Medium',
    issueHint: 'Garbage Dump Uncleared for Over 48 Hours',
    canonicalIssueIds: ['sw-001', 'sw-002', 'sw-005', 'sw-006', 'sw-010', 'sw-013']
  },
  'Vandalism Issues': {
    category: 'Parks, Gardens & Trees',
    severity: 'Medium',
    issueHint: 'Broken / Vandalized Park Benches',
    canonicalIssueIds: ['pk-005']
  },
  'Dead Animal Pollution': {
    category: 'Solid Waste & Sanitation',
    severity: 'Critical Crisis',
    issueHint: 'Dead Animal Carcass on Public Road (Urgent)',
    canonicalIssueIds: ['sw-003']
  },
  'Damaged concrete structures': {
    category: 'Roads & Footpaths',
    severity: 'High',
    issueHint: 'Damaged Curbstones and Edge Retaining Wall',
    canonicalIssueIds: ['rd-018']
  },
  'Damaged Electric wires and poles': {
    category: 'Street Lighting & Electrical',
    severity: 'Critical Crisis',
    issueHint: 'Snapped / Hanging Overhead Electrical Wire',
    canonicalIssueIds: ['lt-005', 'lt-006', 'lt-007', 'lt-011', 'lt-014']
  },
  'Drainage Overflow / Open Drainage': {
    category: 'Water Supply & Sewerage',
    severity: 'Critical Crisis',
    issueHint: 'Underground Sewer Line Overflowing on Street',
    canonicalIssueIds: ['wt-001', 'wt-002', 'wt-007', 'wt-008', 'wt-011', 'wt-012']
  },
  'Open / Damaged Manhole': {
    category: 'Roads & Footpaths',
    severity: 'Critical Crisis',
    issueHint: 'Missing Manhole Cover on Roadway',
    canonicalIssueIds: ['rd-004', 'rd-005']
  }
};

export function isCategorySupportedByYolo(category = '') {
  const clean = String(category || '').trim().toLowerCase();
  if (!clean) return false;
  return Object.values(YOLO_CLASS_MAPPING).some(m => m.category.toLowerCase() === clean);
}

let workerProc = null;
let workerReadyPromise = null;
let nextReqId = 1;
const pending = new Map();

function resetWorker(reason = 'worker exited') {
  workerProc = null;
  workerReadyPromise = null;
  for (const [id, entry] of pending.entries()) {
    clearTimeout(entry.timer);
    entry.reject(new Error(reason));
    pending.delete(id);
  }
}

function ensureWorker() {
  if (process.env.NODE_ENV === 'test' || process.env.YOLO_ENABLED === 'false') {
    return Promise.reject(new Error('YOLO worker disabled in current environment'));
  }
  if (!fs.existsSync(YOLO_MODEL_PATH) || !fs.existsSync(WORKER_SCRIPT)) {
    return Promise.reject(new Error('YOLO model or worker script not found'));
  }
  if (workerReadyPromise && workerProc && !workerProc.killed) {
    return workerReadyPromise;
  }

  workerReadyPromise = new Promise((resolve, reject) => {
    const proc = spawn(PYTHON_BIN, [WORKER_SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, YOLO_MODEL_PATH }
    });
    workerProc = proc;

    const startupTimer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // ignore
      }
      resetWorker('YOLO worker startup timeout');
      reject(new Error('YOLO worker startup timeout'));
    }, 25000);

    let isReady = false;
    const rl = readline.createInterface({ input: proc.stdout });

    rl.on('line', line => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }

      if (!isReady && Object.prototype.hasOwnProperty.call(msg, 'ready')) {
        clearTimeout(startupTimer);
        if (msg.ready) {
          isReady = true;
          console.log(`[YOLO11s] Loaded ${msg.model} (${Object.keys(msg.classes || {}).length} classes)`);
          resolve(proc);
        } else {
          resetWorker(msg.error || 'YOLO worker failed to initialize');
          reject(new Error(msg.error || 'YOLO worker failed to initialize'));
        }
        return;
      }

      if (msg.id != null && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.ok) {
          entry.resolve(msg);
        } else {
          entry.reject(new Error(msg.error || 'YOLO inference failed'));
        }
      }
    });

    proc.stderr.on('data', chunk => {
      const text = chunk.toString().trim();
      if (text && !text.includes('Creating new Ultralytics')) {
        console.warn('[YOLO11s stderr]', text);
      }
    });

    proc.on('error', err => {
      clearTimeout(startupTimer);
      resetWorker(err.message);
      if (!isReady) reject(err);
    });

    proc.on('exit', code => {
      clearTimeout(startupTimer);
      resetWorker(`YOLO worker exited with code ${code}`);
      if (!isReady) reject(new Error(`YOLO worker exited with code ${code}`));
    });
  });

  return workerReadyPromise;
}

/**
 * Run YOLO11s civic-10cls object detection on an image buffer.
 * Returns null if YOLO is disabled/unavailable so caller can fall back cleanly.
 */
export async function detectWithYolo(imageBuffer, { conf = YOLO_CONF } = {}) {
  if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) return null;
  if (process.env.NODE_ENV === 'test' || process.env.YOLO_ENABLED === 'false') return null;

  const remoteUrl = (process.env.YOLO_SERVICE_URL || '').trim().replace(/\/+$/, '');
  if (remoteUrl) {
    try {
      const res = await fetch(`${remoteUrl}/detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          imageBase64: imageBuffer.toString('base64'),
          conf
        })
      });
      if (res.ok) {
        return await res.json();
      }
      console.warn(`[YOLO11s REMOTE FALLBACK] HTTP ${res.status}, falling back to local worker`);
    } catch (err) {
      console.warn('[YOLO11s REMOTE FALLBACK]', err.message);
    }
  }

  try {
    const proc = await ensureWorker();
    const id = nextReqId++;
    const payload = JSON.stringify({
      id,
      imageBase64: imageBuffer.toString('base64'),
      conf
    });

    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('YOLO inference timeout'));
      }, 10000);

      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(`${payload}\n`);
    });
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[YOLO11s FALLBACK]', err.message);
    }
    return null;
  }
}

export function warmUpYoloWorker() {
  if (process.env.NODE_ENV === 'test' || process.env.YOLO_ENABLED === 'false') return;
  ensureWorker().catch(err => {
    console.warn('[YOLO11s WARMUP SKIPPED]', err.message);
  });
}
