import crypto from 'node:crypto';
import { REGIONAL_SHARDS } from './shardingService.js';

export const GENESIS_PREV_HASH = '0'.repeat(64);
const shardLocks = new Map();

function sortKeysDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const v = value[key];
      if (v !== undefined) {
        sorted[key] = sortKeysDeep(v);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Deterministically serialize an object with recursively sorted keys.
 */
export function canonicalStringify(obj) {
  return JSON.stringify(sortKeysDeep(obj ?? {}));
}

/**
 * Return SHA-256 hex digest of the canonicalized JSON payload.
 */
export function hashPayload(data) {
  const snapshot = typeof data === 'string' ? data : canonicalStringify(data);
  return crypto.createHash('sha256').update(snapshot).digest('hex');
}

function computeBlockHash({ shardId, blockIndex, timestamp, complaintId, eventType, payloadHash, previousHash }) {
  const preimage = `${shardId}|${blockIndex}|${timestamp}|${complaintId}|${eventType}|${payloadHash}|${previousHash}`;
  return crypto.createHash('sha256').update(preimage).digest('hex');
}

function withShardLock(shardId, fn) {
  const prev = shardLocks.get(shardId) || Promise.resolve();
  const next = prev.then(fn, fn);
  shardLocks.set(shardId, next.catch(() => {}));
  return next;
}

/**
 * Append a tamper-evident block to the specified geo-shard chain.
 * Uses an in-process per-shard mutex + retry on unique (shard_id, block_index) conflict.
 */
export async function appendBlock(db, { shardId = 'shard_west', complaintId, eventType, actorRole, data = {} }) {
  const resolvedShard = shardId || 'shard_west';
  return withShardLock(resolvedShard, async () => {
    const payloadSnapshot = canonicalStringify(data);
    const payloadHash = hashPayload(payloadSnapshot);

    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const latest = await db.getLatestLedgerBlock(resolvedShard);
      const blockIndex = latest ? latest.blockIndex + 1 : 0;
      const previousHash = latest ? latest.blockHash : GENESIS_PREV_HASH;
      const timestamp = new Date().toISOString();
      const blockHash = computeBlockHash({
        shardId: resolvedShard,
        blockIndex,
        timestamp,
        complaintId,
        eventType,
        payloadHash,
        previousHash
      });

      const block = {
        id: `blk-${resolvedShard}-${blockIndex}-${crypto.randomBytes(4).toString('hex')}`,
        shardId: resolvedShard,
        blockIndex,
        timestamp,
        complaintId,
        eventType,
        actorRole: String(actorRole || 'SYSTEM').toUpperCase(),
        payloadSnapshot,
        payloadHash,
        previousHash,
        blockHash
      };

      try {
        return await db.insertLedgerBlock(block);
      } catch (err) {
        lastErr = err;
        const msg = String(err?.message || '').toLowerCase();
        if (!msg.includes('unique') && !msg.includes('duplicate') && err?.code !== '23505') {
          throw err;
        }
      }
    }
    throw lastErr || new Error('Failed to append block after retries');
  });
}

/**
 * Verify every block's payload_hash, block_hash, and previous_hash link in ascending block_index order.
 */
export async function verifyShardChain(db, shardId) {
  const blocks = await db.getLedgerBlocks({ shardId, limit: 10000, order: 'ASC' });
  let expectedIndex = 0;
  let expectedPrevHash = GENESIS_PREV_HASH;

  for (const b of blocks) {
    if (b.blockIndex !== expectedIndex) {
      return {
        shardId,
        valid: false,
        totalBlocks: blocks.length,
        latestHash: blocks[blocks.length - 1]?.blockHash || null,
        brokenAt: b.blockIndex,
        reason: `Block index gap or out-of-order block at index ${b.blockIndex} (expected ${expectedIndex}).`
      };
    }

    if (b.previousHash !== expectedPrevHash) {
      return {
        shardId,
        valid: false,
        totalBlocks: blocks.length,
        latestHash: blocks[blocks.length - 1]?.blockHash || null,
        brokenAt: b.blockIndex,
        reason: `Broken previous_hash link at block #${b.blockIndex}.`
      };
    }

    let parsedPayload;
    try {
      parsedPayload = JSON.parse(b.payloadSnapshot);
    } catch {
      return {
        shardId,
        valid: false,
        totalBlocks: blocks.length,
        latestHash: blocks[blocks.length - 1]?.blockHash || null,
        brokenAt: b.blockIndex,
        reason: `Corrupted payload_snapshot JSON at block #${b.blockIndex}.`
      };
    }

    const recomputedPayloadHash = hashPayload(parsedPayload);
    if (recomputedPayloadHash !== b.payloadHash) {
      return {
        shardId,
        valid: false,
        totalBlocks: blocks.length,
        latestHash: blocks[blocks.length - 1]?.blockHash || null,
        brokenAt: b.blockIndex,
        reason: `Payload hash mismatch at block #${b.blockIndex} (payload_snapshot was altered).`
      };
    }

    const recomputedBlockHash = computeBlockHash({
      shardId: b.shardId,
      blockIndex: b.blockIndex,
      timestamp: b.timestamp,
      complaintId: b.complaintId,
      eventType: b.eventType,
      payloadHash: b.payloadHash,
      previousHash: b.previousHash
    });

    if (recomputedBlockHash !== b.blockHash) {
      return {
        shardId,
        valid: false,
        totalBlocks: blocks.length,
        latestHash: blocks[blocks.length - 1]?.blockHash || null,
        brokenAt: b.blockIndex,
        reason: `Block hash mismatch at block #${b.blockIndex} (block fields were altered).`
      };
    }

    expectedIndex += 1;
    expectedPrevHash = b.blockHash;
  }

  return {
    shardId,
    valid: true,
    totalBlocks: blocks.length,
    latestHash: blocks.length > 0 ? blocks[blocks.length - 1].blockHash : null
  };
}

/**
 * Verify all 5 regional geo-shard chains.
 */
export async function verifyAllChains(db) {
  const shardIds = Object.keys(REGIONAL_SHARDS);
  const shards = [];
  let valid = true;
  let totalBlocks = 0;
  let brokenAt = null;
  let reason = null;

  for (const shardId of shardIds) {
    const res = await verifyShardChain(db, shardId);
    shards.push(res);
    totalBlocks += res.totalBlocks;
    if (!res.valid && valid) {
      valid = false;
      brokenAt = { shardId, blockIndex: res.brokenAt };
      reason = res.reason;
    }
  }

  return {
    valid,
    totalBlocks,
    shards,
    ...(brokenAt ? { brokenAt, reason } : {})
  };
}

/**
 * Return the full ordered blockchain proof for a complaint + live DB vs. Ledger comparison.
 */
export async function getComplaintProof(db, complaintId) {
  const complaint = await db.getComplaintById(complaintId);
  if (!complaint) return null;

  const blocks = await db.getLedgerBlocks({ complaintId, limit: 1000, order: 'ASC' });
  if (blocks.length === 0) {
    return {
      complaintId,
      shardId: complaint.shardId || 'shard_west',
      status: 'LEGACY_UNANCHORED',
      valid: true,
      dbMatchesLedger: null,
      totalBlocks: 0,
      blocks: []
    };
  }

  const shardAudit = await verifyShardChain(db, complaint.shardId || blocks[0].shardId);
  const latestBlock = blocks[blocks.length - 1];
  let latestPayload = {};
  try {
    latestPayload = JSON.parse(latestBlock.payloadSnapshot);
  } catch {
    latestPayload = {};
  }

  // Compare live DB state against latest anchored ledger state
  const mismatches = [];
  if (latestPayload.status && complaint.status !== latestPayload.status) {
    mismatches.push(`status (DB: "${complaint.status}" vs Ledger: "${latestPayload.status}")`);
  }
  if (
    latestPayload.assigned_worker_id !== undefined &&
    (complaint.assignedWorkerId || null) !== (latestPayload.assigned_worker_id || null)
  ) {
    mismatches.push(
      `assignedWorkerId (DB: "${complaint.assignedWorkerId || ''}" vs Ledger: "${latestPayload.assigned_worker_id || ''}")`
    );
  }
  if (
    latestPayload.escalation_level !== undefined &&
    Number(complaint.escalationLevel || 0) !== Number(latestPayload.escalation_level || 0)
  ) {
    mismatches.push(
      `escalationLevel (DB: ${complaint.escalationLevel || 0} vs Ledger: ${latestPayload.escalation_level || 0})`
    );
  }

  const dbMatchesLedger = mismatches.length === 0;
  const overallValid = shardAudit.valid && dbMatchesLedger;

  return {
    complaintId,
    shardId: complaint.shardId || blocks[0].shardId,
    status: overallValid ? 'VERIFIED' : 'TAMPER_DETECTED',
    valid: shardAudit.valid,
    dbMatchesLedger,
    mismatches,
    chainReason: shardAudit.reason || null,
    brokenAt: shardAudit.brokenAt ?? null,
    totalBlocks: blocks.length,
    blocks: blocks.map(b => {
      let parsed = {};
      try {
        parsed = JSON.parse(b.payloadSnapshot);
      } catch {
        parsed = {};
      }
      return {
        ...b,
        payloadData: parsed
      };
    })
  };
}
