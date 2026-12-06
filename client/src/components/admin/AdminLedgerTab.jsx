import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Link2, Layers } from 'lucide-react';
import { api } from '../../utils/api';
import BlockchainProofModal, { CopyHashButton } from '../BlockchainProofModal';

const SHARD_OPTIONS = [
  { id: '', label: 'All 5 Regional Shards' },
  { id: 'shard_west', label: 'shard_west (West)' },
  { id: 'shard_south', label: 'shard_south (South)' },
  { id: 'shard_north', label: 'shard_north (North)' },
  { id: 'shard_east', label: 'shard_east (East)' },
  { id: 'shard_central', label: 'shard_central (Central)' }
];

export default function AdminLedgerTab({ isMobile = false }) {
  const [auditResult, setAuditResult] = useState(null);
  const [auditing, setAuditing] = useState(false);
  const [selectedShard, setSelectedShard] = useState('');
  const [blocks, setBlocks] = useState([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [proofTicketId, setProofTicketId] = useState(null);
  const [error, setError] = useState(null);

  const runAudit = async () => {
    setAuditing(true);
    setError(null);
    try {
      const res = await api.verifyChain();
      setAuditResult(res);
    } catch (err) {
      setError(err.message || 'Chain audit failed');
    } finally {
      setAuditing(false);
    }
  };

  const loadBlocks = async (shard = selectedShard) => {
    setLoadingBlocks(true);
    try {
      const res = await api.getLedgerBlocks({ shard, limit: 50, offset: 0 });
      setBlocks(res.blocks || []);
    } catch (err) {
      setError(err.message || 'Failed to load ledger blocks');
    } finally {
      setLoadingBlocks(false);
    }
  };

  useEffect(() => {
    runAudit();
  }, []);

  useEffect(() => {
    loadBlocks(selectedShard);
  }, [selectedShard]);

  return (
    <div className="space-y-4 min-w-0">
      {/* Audit Header & Action */}
      <div className={`bg-white dark:bg-slate-800 rounded-xl p-4 border border-[#D1D9E6] dark:border-slate-700 shadow-sm flex ${isMobile ? 'flex-col gap-3' : 'flex-wrap items-center justify-between gap-3'}`}>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0" />
            Multi-Shard Tamper-Evident Blockchain Ledger
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Independent SHA-256 hash chains per regional shard (zero PII sealed on-chain).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            runAudit();
            loadBlocks(selectedShard);
          }}
          disabled={auditing || loadingBlocks}
          className={`${isMobile ? 'w-full justify-center' : ''} px-4 py-2 bg-[#003366] hover:bg-[#002244] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center gap-2 transition-colors`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
          {auditing ? 'Auditing All Shards...' : 'Run Full Chain Audit'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Overall Audit Status + 5 Shard Health Cards */}
      {auditResult && (
        <div className="space-y-3">
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
              auditResult.valid
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
            }`}
          >
            <div className="flex items-center gap-2 font-bold min-w-0">
              {auditResult.valid ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0" />
              )}
              <span className="truncate">
                {auditResult.valid
                  ? `All 5 Geo-Shard Chains Verified (${auditResult.totalBlocks} total blocks)`
                  : `Chain Compromised at ${auditResult.brokenAt?.shardId} Block #${auditResult.brokenAt?.blockIndex}: ${auditResult.reason}`}
              </span>
            </div>
          </div>

          <div className={`grid ${isMobile ? 'grid-cols-1 gap-2.5' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3'}`}>
            {(auditResult.shards || []).map(s => (
              <div
                key={s.shardId}
                className="bg-white dark:bg-slate-800 rounded-xl p-3 border border-slate-200 dark:border-slate-700 space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1">
                    <Layers className="w-3 h-3 text-sky-500 flex-shrink-0" />
                    {s.shardId}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 ${
                      s.valid
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                        : 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300'
                    }`}
                  >
                    {s.valid ? 'Verified' : 'Compromised'}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {s.totalBlocks} {s.totalBlocks === 1 ? 'Block' : 'Blocks'}
                </p>
                <CopyHashButton label="Head" value={s.latestHash || ''} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Blocks Explorer */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-[#D1D9E6] dark:border-slate-700 shadow-sm overflow-hidden">
        <div className={`p-3.5 border-b border-slate-100 dark:border-slate-700 flex ${isMobile ? 'flex-col gap-2' : 'items-center justify-between gap-3'}`}>
          <h4 className="text-xs font-bold text-slate-800 dark:text-white">
            Recent Sealed Ledger Blocks ({blocks.length})
          </h4>
          <select
            value={selectedShard}
            disabled={loadingBlocks}
            onChange={e => setSelectedShard(e.target.value)}
            className={`${isMobile ? 'w-full' : ''} px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-50`}
          >
            {SHARD_OPTIONS.map(opt => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {loadingBlocks ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading blocks...</div>
        ) : blocks.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No blocks sealed in this shard yet. Create or update a grievance to anchor the first block.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700">
            {blocks.map(b => (
              <div
                key={b.id}
                onClick={() => setSelectedBlock(selectedBlock?.id === b.id ? null : b)}
                className="p-3.5 hover:bg-slate-50 dark:hover:bg-slate-900/40 cursor-pointer transition-colors space-y-2 min-w-0"
              >
                <div className={`flex ${isMobile ? 'flex-col gap-1.5' : 'items-center justify-between gap-2'}`}>
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#0F2D52] text-white">
                      #{b.blockIndex}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      {b.shardId}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                      {b.eventType}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {b.complaintId}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[10px] font-mono text-slate-400">
                      {new Date(b.timestamp).toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setProofTicketId(b.complaintId);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                    >
                      Ticket Proof
                    </button>
                  </div>
                </div>

                {selectedBlock?.id === b.id && (
                  <div className="pt-2 space-y-2 min-w-0" onClick={e => e.stopPropagation()}>
                    <div className={`grid ${isMobile ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'} gap-1.5 min-w-0`}>
                      <CopyHashButton label="Block" value={b.blockHash} />
                      <CopyHashButton label="Prev" value={b.previousHash} />
                      <CopyHashButton label="Payload" value={b.payloadHash} />
                    </div>
                    <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10px] overflow-x-auto max-w-full whitespace-pre-wrap break-words">
                      {JSON.stringify(b.payloadData, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {proofTicketId && (
        <BlockchainProofModal
          ticketId={proofTicketId}
          onClose={() => setProofTicketId(null)}
          isMobile={isMobile}
        />
      )}
    </div>
  );
}
