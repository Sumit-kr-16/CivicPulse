import React, { useState } from 'react';
import {
  X,
  MapPin,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  User,
  ArrowRight,
  ExternalLink,
  SplitSquareVertical,
  Camera,
  Layers,
  Link2
} from 'lucide-react';
import { getStatusBadge, getSeverityBadge } from '../data/civicIssues';
import InteractiveMap from './InteractiveMap';
import BlockchainProofModal from './BlockchainProofModal';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';

export default function ComplaintDetailsModal({ complaint, onClose, onStatusUpdated, darkMode = false, isMobile = false }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'comparison' | 'map'
  const [sliderPosition, setSliderPosition] = useState(50); // For Before/After comparison
  const [reopenMode, setReopenMode] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyError, setVerifyError] = useState(null);
  const [showProofModal, setShowProofModal] = useState(false);

  if (!complaint) return null;

  const statusBadge = getStatusBadge(complaint.status);
  const severityBadge = getSeverityBadge(complaint.severity);
  const isResolved = complaint.status === 'Resolved';
  const isPendingVerification = complaint.status === 'Pending Verification';
  const isReporter = user?.id && complaint.userId === user.id;
  const hasCitizenImage = Boolean(complaint.imageUrl);
  const hasResolutionProof = Boolean(complaint.resolutionProof && complaint.resolutionProof.resolvedImageUrl);

  const handleCitizenVerify = async action => {
    setVerifySubmitting(true);
    setVerifyError(null);
    try {
      await api.citizenVerifyComplaint(complaint.id, { action, reason: reopenReason.trim() });
      if (onStatusUpdated) onStatusUpdated();
      onClose();
    } catch (err) {
      setVerifyError(err.message || 'Verification failed');
    } finally {
      setVerifySubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200 transition-colors">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
              {complaint.id}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${statusBadge.bg}`}
            >
              <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
              {complaint.status}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${severityBadge.bg}`}
            >
              {complaint.severity} Priority
            </span>
            <button
              type="button"
              onClick={() => setShowProofModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#0F2D52] hover:bg-[#1a4070] text-white transition-colors"
            >
              <Link2 className="w-3 h-3 text-sky-300" />
              Ledger Proof
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 px-5 pt-3 border-b border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('overview')}
            className={`pb-2.5 px-3 border-b-2 transition-colors ${
              activeTab === 'overview'
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            Grievance Overview
          </button>
          {hasCitizenImage && hasResolutionProof && (
            <button
              onClick={() => setActiveTab('comparison')}
              className={`pb-2.5 px-3 border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'comparison'
                  ? 'border-emerald-600 text-emerald-600 font-bold'
                  : 'border-transparent text-emerald-600/80 hover:text-emerald-700'
              }`}
            >
              <SplitSquareVertical className="w-3.5 h-3.5" />
              Before & After Repair Proof
            </button>
          )}
          <button
            onClick={() => setActiveTab('map')}
            className={`pb-2.5 px-3 border-b-2 transition-colors ${
              activeTab === 'map'
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            Site GIS Map
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'overview' && (
            <>
              {/* Title & Core Details */}
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-snug">
                  {complaint.issueTitle}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400 mt-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Dept: {complaint.department}
                  </span>
                  <span>•</span>
                  <span>Category: {complaint.category}</span>
                </div>
              </div>

              {/* Information Metadata Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Location Card */}
                <div className="space-y-3 bg-slate-50/70 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 font-semibold uppercase text-[10px] tracking-wider block mb-1">
                      Reported Location
                    </span>
                    <p className="font-medium text-slate-800 dark:text-slate-200 flex items-start gap-1.5">
                      <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
                      {complaint.address}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-1 pl-5">
                      GPS: {complaint.latitude?.toFixed(6)}°N, {complaint.longitude?.toFixed(6)}°E
                    </p>
                    <p className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 pl-5">
                      Accuracy: ±{complaint.accuracy || 3.5}m • Geotag Verified
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Filed by: <strong>{complaint.userName}</strong></span>
                    <span>Date: {new Date(complaint.createdAt).toLocaleDateString()}</span>
                  </div>

                  {complaint.routedOffice && (
                    <div className="p-2.5 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-lg text-[11px] space-y-1">
                      <span className="font-bold block text-[10px] uppercase tracking-wider text-sky-700 dark:text-sky-400">
                        H3 Nearest Office ({complaint.routedOffice.distanceMeters != null
                          ? `${complaint.routedOffice.distanceMeters.toLocaleString()} m ${complaint.routedOffice.bearingFromOffice || ''} of office`
                          : `${complaint.routedOffice.distanceKm} km`})
                      </span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {complaint.routedOffice.name}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 font-mono text-[10px]">
                        {complaint.routedOffice.email} • {complaint.routedOffice.phone}
                      </p>
                      {complaint.routedOffice.officeLatitude != null && (
                        <p className="text-slate-500 dark:text-slate-400 font-mono text-[10px]">
                          Office GPS: {Number(complaint.routedOffice.officeLatitude).toFixed(4)}°N, {Number(complaint.routedOffice.officeLongitude).toFixed(4)}°E
                        </p>
                      )}
                      {complaint.routedOffice.complaintH3Res7 && (
                        <p className="text-indigo-600 dark:text-indigo-300 font-mono text-[10px]">
                          Uber H3 Cell: {complaint.routedOffice.complaintH3Res7} (Res 7)
                        </p>
                      )}
                      {complaint.routedOffice.mapsUrl && (
                        <a
                          href={complaint.routedOffice.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold hover:underline pt-0.5"
                        >
                          Open Complaint GPS in Maps <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Description Card */}
                <div className="space-y-3 bg-slate-50/70 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 font-semibold uppercase text-[10px] tracking-wider block mb-1">
                      Citizen Description
                    </span>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed bg-white dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                      {complaint.description || 'No additional notes provided by citizen.'}
                    </p>
                  </div>

                  {complaint.adminNotes && (
                    <div className="p-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-900 dark:text-amber-200">
                      <span className="font-bold block text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-0.5">
                        Official Municipal Note:
                      </span>
                      {complaint.adminNotes}
                    </div>
                  )}

                  {complaint.aiMetadata && (
                    <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-lg text-indigo-950 dark:text-indigo-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[10px] uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                          AI Vision Triage ({complaint.aiMetadata.model || complaint.aiMetadata.engine})
                        </span>
                        {complaint.aiMetadata.confidence != null && (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300">
                            {Math.round(complaint.aiMetadata.confidence * 100)}% conf
                          </span>
                        )}
                      </div>
                      {complaint.aiMetadata.detectedClass ? (
                        <p className="text-[11px] font-semibold">
                          Detected: {complaint.aiMetadata.detectedClass} → {complaint.aiMetadata.suggestedCategory} ({complaint.aiMetadata.suggestedSeverity})
                        </p>
                      ) : (
                        <p className="text-[11px]">
                          Engine: {complaint.aiMetadata.engine} • Suggested: {complaint.aiMetadata.suggestedCategory} ({complaint.aiMetadata.suggestedSeverity})
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Geotagged Photo */}
              {hasCitizenImage && (
                <div className="space-y-2">
                  <span className="text-slate-400 dark:text-slate-500 font-semibold uppercase text-[10px] tracking-wider block">
                    Citizen Geotagged Photo Evidence
                  </span>
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 aspect-[16/9] max-w-lg">
                    <img
                      src={complaint.imageUrl}
                      alt="Geotag Evidence"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Citizen 48-Hour Verification Loop (Pending Verification) */}
              {isPendingVerification && (
                <div className="p-4 bg-teal-50 dark:bg-teal-950/40 border border-teal-300 dark:border-teal-700 rounded-xl space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-sm text-teal-950 dark:text-teal-200">
                        Repair Submitted — Awaiting Citizen Verification
                      </h4>
                      <p className="text-teal-800 dark:text-teal-300 mt-0.5">
                        {complaint.resolutionProof?.notes || 'Field engineer submitted live geotagged After-photo.'}
                      </p>
                    </div>
                    {complaint.resolutionProof?.resolutionDistanceMeters != null && (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[10px]">
                        GPS Verified ({complaint.resolutionProof.resolutionDistanceMeters}m from site)
                      </span>
                    )}
                  </div>

                  {complaint.verificationDueAt && (
                    <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                      Auto-resolves if undisputed by: {new Date(complaint.verificationDueAt).toLocaleString()}
                    </p>
                  )}

                  {verifyError && (
                    <div className="p-2 bg-red-50 border border-red-200 text-red-700 rounded-lg">{verifyError}</div>
                  )}

                  {isReporter && (
                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={verifySubmitting}
                          onClick={() => handleCitizenVerify('confirm')}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                        >
                          {verifySubmitting ? 'Submitting...' : 'Confirm Resolved'}
                        </button>
                        <button
                          type="button"
                          disabled={verifySubmitting}
                          onClick={() => setReopenMode(!reopenMode)}
                          className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                        >
                          Reopen Issue
                        </button>
                      </div>
                      {reopenMode && (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={2}
                            value={reopenReason}
                            onChange={e => setReopenReason(e.target.value)}
                            placeholder="Explain why the repair is incomplete or unsatisfactory (min 5 chars)..."
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-rose-300 rounded-lg text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={verifySubmitting || reopenReason.trim().length < 5}
                            onClick={() => handleCitizenVerify('reopen')}
                            className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white font-bold"
                          >
                            Submit Reopen Request
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Resolution Status Banner (if resolved) */}
              {isResolved && (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-start gap-3">
                  <div className="p-2 bg-emerald-600 text-white rounded-lg flex-shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0 text-xs">
                    <h4 className="font-bold text-sm text-emerald-950 dark:text-emerald-200">
                      Issue Resolved & Verified by Field Engineer
                    </h4>
                    <p className="text-emerald-800 dark:text-emerald-300 mt-1">
                      {complaint.resolutionProof?.notes ||
                        'Repair completed and certified by the municipal ward inspector.'}
                    </p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono mt-1.5">
                      Closed on:{' '}
                      {new Date(
                        complaint.resolutionProof?.resolvedAt || complaint.updatedAt
                      ).toLocaleString()}
                    </p>
                  </div>
                </div>
              )}

              {/* Grievance Resolution Timeline */}
              <div className="border-t border-slate-200 dark:border-slate-700 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-3 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> Grievance Resolution Lifecycle
                </h4>
                <div className="space-y-3 relative pl-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                  {complaint.timeline?.map((step, idx) => (
                    <div key={idx} className="relative">
                      <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-sky-600 ring-4 ring-white dark:ring-slate-800" />
                      <div className="text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                          <span>{step.title}</span>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">
                            {new Date(step.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{step.comment}</p>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 block">
                          Action by: {step.actor}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Before & After Comparison Tab */}
          {activeTab === 'comparison' && hasResolutionProof && (
            <div className="space-y-4">
              <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
                <span>
                  Drag slider to compare <strong>Reported Photo (Before)</strong> vs{' '}
                  <strong>Resolved Photo (After)</strong>
                </span>
                <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  VERIFIED REPAIR
                </span>
              </div>

              {/* Interactive Comparison Slider */}
              <div className="relative w-full aspect-[16/9] rounded-xl overflow-hidden select-none border border-slate-300 dark:border-slate-700 shadow-md">
                <img
                  src={complaint.resolutionProof.resolvedImageUrl}
                  alt="After Repair"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute top-3 right-3 bg-emerald-600/90 text-white font-mono text-[11px] font-bold px-2.5 py-1 rounded backdrop-blur-md shadow">
                  AFTER REPAIR (RESOLVED)
                </div>

                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${sliderPosition}%` }}
                >
                  <img
                    src={complaint.imageUrl}
                    alt="Before Repair"
                    className="absolute inset-0 w-full h-full object-cover max-w-none"
                    style={{ width: `${10000 / Math.max(1, sliderPosition)}%` }}
                  />
                  <div className="absolute top-3 left-3 bg-red-600/90 text-white font-mono text-[11px] font-bold px-2.5 py-1 rounded backdrop-blur-md shadow">
                    BEFORE (REPORTED)
                  </div>
                </div>

                <div
                  className="absolute top-0 bottom-0 w-1 bg-white cursor-ew-resize shadow-[0_0_10px_rgba(0,0,0,0.5)] flex items-center justify-center"
                  style={{ left: `${sliderPosition}%` }}
                >
                  <div className="w-8 h-8 rounded-full bg-white shadow-xl border-2 border-sky-600 flex items-center justify-center text-sky-700 text-xs font-bold">
                    ↔
                  </div>
                </div>

                <input
                  type="range"
                  min="1"
                  max="99"
                  value={sliderPosition}
                  onChange={e => setSliderPosition(Number(e.target.value))}
                  className="absolute inset-0 opacity-0 cursor-ew-resize w-full h-full"
                />
              </div>
            </div>
          )}

          {/* Map Tab */}
          {activeTab === 'map' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  Exact GPS Coordinates: {complaint.latitude?.toFixed(6)}°N, {complaint.longitude?.toFixed(6)}°E
                </span>
              </div>
              <InteractiveMap
                center={[complaint.latitude, complaint.longitude]}
                zoom={16}
                complaints={[complaint]}
                height="340px"
                darkMode={darkMode}
              />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/50 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
            CivicPulse Municipal Reference: #{complaint.id}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white font-medium rounded-xl transition-colors"
          >
            Close Details
          </button>
        </div>
      </div>
      {showProofModal && (
        <BlockchainProofModal
          ticketId={complaint.id}
          onClose={() => setShowProofModal(false)}
          isMobile={isMobile || (typeof window !== 'undefined' && window.innerWidth < 640)}
        />
      )}
    </div>
  );
}
