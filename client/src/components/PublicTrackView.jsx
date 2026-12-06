import React, { useEffect, useState } from 'react';
import { ShieldCheck, MapPin, Clock, CheckCircle2, ArrowLeft, Link2 } from 'lucide-react';
import { api } from '../utils/api';
import { getStatusBadge, getSeverityBadge } from '../data/civicIssues';
import BlockchainProofModal from './BlockchainProofModal';

export default function PublicTrackView({ ticketId, onBack }) {
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showProofModal, setShowProofModal] = useState(false);

  useEffect(() => {
    api.getPublicTrack(ticketId)
      .then(setTicket)
      .catch(err => setError(err.message || 'Ticket not found'))
      .finally(() => setLoading(false));
  }, [ticketId]);

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900">
      <header className="bg-[#0F2D52] text-white py-3 px-4 sm:px-8 sticky top-0 z-40">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-sky-300" />
            <div>
              <h1 className="text-base font-bold">CivicPulse — Public Grievance Tracker</h1>
              <p className="text-[11px] text-blue-200">Zero-Login Public Status &amp; Repair Proof</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Portal Home
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6">
        {loading ? (
          <div className="bg-white rounded-2xl p-8 text-center text-xs text-slate-500">Loading ticket {ticketId}...</div>
        ) : error ? (
          <div className="bg-white rounded-2xl p-8 text-center text-xs text-red-600">{error}</div>
        ) : ticket && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold px-2.5 py-1 rounded bg-slate-100">{ticket.id}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowProofModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-[#0F2D52] hover:bg-[#1a4070] text-white transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5 text-sky-300" />
                  View Blockchain Proof
                </button>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getSeverityBadge(ticket.severity).bg}`}>
                  {ticket.severity}
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getStatusBadge(ticket.status).bg}`}>
                  <span className={`w-2 h-2 rounded-full ${getStatusBadge(ticket.status).dot}`} />
                  {ticket.status}
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900">{ticket.issueTitle}</h2>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-600" />
                {ticket.address} • {ticket.ward}
              </p>
              {ticket.routedOffice && (
                <p className="text-xs text-sky-700 font-semibold mt-1">
                  Routed Office: {ticket.routedOffice.name}
                </p>
              )}
            </div>

            {(ticket.imageUrl || ticket.resolutionProof?.resolvedImageUrl) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {ticket.imageUrl && (
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Before (Reported)</span>
                    <img src={ticket.imageUrl} alt="Reported" className="w-full h-48 object-cover rounded-xl border" />
                  </div>
                )}
                {ticket.resolutionProof?.resolvedImageUrl && (
                  <div>
                    <span className="text-[10px] font-bold uppercase text-emerald-600 block mb-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> After (Verified Repair)
                    </span>
                    <img src={ticket.resolutionProof.resolvedImageUrl} alt="Resolved" className="w-full h-48 object-cover rounded-xl border border-emerald-300" />
                  </div>
                )}
              </div>
            )}

            <div className="border-t pt-4">
              <h3 className="text-xs font-bold uppercase text-slate-500 mb-3 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-600" /> Grievance Timeline
              </h3>
              <div className="space-y-3 pl-4 border-l-2 border-slate-200">
                {(ticket.timeline || []).map((t, i) => (
                  <div key={i} className="text-xs">
                    <p className="font-bold text-slate-900">{t.title}</p>
                    <p className="text-slate-600">{t.comment}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{new Date(t.timestamp).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {showProofModal && (
        <BlockchainProofModal
          ticketId={ticketId}
          onClose={() => setShowProofModal(false)}
          isMobile={typeof window !== 'undefined' && window.innerWidth < 640}
        />
      )}
    </div>
  );
}
