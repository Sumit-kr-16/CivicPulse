import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Link2
} from 'lucide-react';
import { api } from '../utils/api';

function truncateHash(hash) {
  if (!hash || typeof hash !== 'string') return '—';
  if (hash.length <= 18) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

export function CopyHashButton({ label, value }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 min-w-0 bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
      <div className="min-w-0 flex items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-slate-500 dark:text-slate-400 flex-shrink-0">{label}:</span>
        <span className="font-mono text-slate-800 dark:text-slate-200 truncate" title={value}>
          {truncateHash(value)}
        </span>
      </div>
      {value && (
        <button
          type="button"
          onClick={handleCopy}
          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 flex-shrink-0"
          title={`Copy ${label}`}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
}

export default function BlockchainProofModal({ ticketId, onClose, isMobile = false }) {
  const [proof, setProof] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedBlocks, setExpandedBlocks] = useState({});

  useEffect(() => {
    if (!ticketId) return;
    setLoading(true);
    setError(null);
    api
      .getTicketProof(ticketId)
      .then(setProof)
      .catch(err => setError(err.message || 'Failed to load blockchain proof'))
      .finally(() => setLoading(false));
  }, [ticketId]);

  if (!ticketId) return null;

  const toggleExpand = id => {
    setExpandedBlocks(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const isLegacy = proof?.status === 'LEGACY_UNANCHORED';
  const isVerified = proof?.status === 'VERIFIED';

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 bg-[#0F2D52] text-white flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-sky-300 flex-shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Hybrid Blockchain Proof — {ticketId}</h3>
              <p className="text-[11px] text-blue-200 truncate">
                SHA-256 Multi-Shard Tamper-Evident Audit Trail
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {loading ? (
            <div className="py-10 text-center text-slate-500 dark:text-slate-400">
              Verifying cryptographic chain for {ticketId}...
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : proof && (
            <>
              {/* Overall Status Banner */}
              {isLegacy ? (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-start gap-3">
                  <Clock className="w-5 h-5 text-slate-500 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 dark:text-slate-200">Pre-Ledger Record</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      This grievance was created before the Hybrid Blockchain Ledger was enabled (0 anchored blocks).
                    </p>
                  </div>
                </div>
              ) : isVerified ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                      Verified on Ledger ({proof.totalBlocks} {proof.totalBlocks === 1 ? 'Block' : 'Blocks'})
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                      Every block hash, previous-hash link, and live database state matches the sealed ledger on{' '}
                      <span className="font-mono font-semibold">{proof.shardId}</span>.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold text-red-800 dark:text-red-200">Tampering Detected</p>
                    {proof.chainReason && (
                      <p className="text-[11px] text-red-700 dark:text-red-300">{proof.chainReason}</p>
                    )}
                    {proof.mismatches?.length > 0 && (
                      <p className="text-[11px] text-red-700 dark:text-red-300">
                        DB Mismatch: {proof.mismatches.join('; ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Live DB vs Ledger Match */}
              {!isLegacy && (
                <div className={`p-3 rounded-xl border flex ${isMobile ? 'flex-col gap-2' : 'items-center justify-between'} bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700`}>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                    <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    Live Database vs. Ledger Match
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border w-fit ${
                      proof.dbMatchesLedger
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800'
                    }`}
                  >
                    {proof.dbMatchesLedger ? 'Match Confirmed' : 'Mismatch Detected'}
                  </span>
                </div>
              )}

              {/* Block Timeline */}
              {proof.blocks?.length > 0 && (
                <div className="space-y-3 pl-3 sm:pl-4 border-l-2 border-sky-200 dark:border-sky-800">
                  {proof.blocks.map(b => {
                    const isExpanded = Boolean(expandedBlocks[b.id]);
                    const mediaHash = b.payloadData?.mediaHash || b.payloadData?.resolution_mediaHash;
                    return (
                      <div
                        key={b.id}
                        className="bg-white dark:bg-slate-900/70 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5 min-w-0"
                      >
                        <div className={`flex ${isMobile ? 'flex-col gap-1.5' : 'items-center justify-between gap-2'}`}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#0F2D52] text-white">
                              Block #{b.blockIndex}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                              {b.eventType}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {b.actorRole}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400">
                            {new Date(b.timestamp).toLocaleString()}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-1.5 min-w-0">
                          <CopyHashButton label="Block Hash" value={b.blockHash} />
                          <CopyHashButton label="Prev Hash" value={b.previousHash} />
                          <CopyHashButton label="Payload Hash" value={b.payloadHash} />
                          {mediaHash ? (
                            <CopyHashButton label="Media Hash" value={mediaHash} />
                          ) : (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 px-2.5 py-1 bg-slate-50/50 dark:bg-slate-900/40 rounded-lg border border-slate-200/70 dark:border-slate-700/60">
                              Media Hash: No media attached
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleExpand(b.id)}
                          className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          {isExpanded ? 'Hide Sealed Payload JSON' : 'Inspect Sealed Payload JSON (Non-PII)'}
                        </button>

                        {isExpanded && (
                          <pre className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10px] overflow-x-auto max-w-full whitespace-pre-wrap break-words">
                            {JSON.stringify(b.payloadData, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
