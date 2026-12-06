import React, { useState, useMemo, useEffect } from 'react';
import { Wrench, MapPin, Navigation, Camera, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import GeotagCamera from './GeotagCamera';
import { getStatusBadge, getSeverityBadge } from '../data/civicIssues';
import { api } from '../utils/api';
import { enqueueOfflineItem } from '../utils/offlineQueue';
import { useAuth } from '../context/AuthContext';

function haversineMeters(lat1, lon1, lat2, lon2) {
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
  const toRad = d => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const SEVERITY_WEIGHT = { 'Critical Crisis': 4, Critical: 4, High: 3, Medium: 2, Low: 1 };

export default function FieldWorkerPortal({ complaints = [], onRefresh, onSelectComplaint, onOfflineQueued }) {
  const { user } = useAuth();
  const [workerGps, setWorkerGps] = useState(null);
  const [resolvingTicket, setResolvingTicket] = useState(null);
  const [showLiveCamera, setShowLiveCamera] = useState(false);
  const [afterImage, setAfterImage] = useState(null);
  const [afterLocation, setAfterLocation] = useState(null);
  const [workNotes, setWorkNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [aiRepairChecking, setAiRepairChecking] = useState(false);
  const [aiRepairResult, setAiRepairResult] = useState(null);

  useEffect(() => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        pos => setWorkerGps({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {}
      );
    }
  }, []);

  const sortedJobs = useMemo(() => {
    return [...complaints].sort((a, b) => {
      // Reopened tickets always surface first
      if (a.status === 'Reopened' && b.status !== 'Reopened') return -1;
      if (b.status === 'Reopened' && a.status !== 'Reopened') return 1;
      // Then unresolved vs resolved
      const aDone = a.status === 'Resolved' || a.status === 'Pending Verification';
      const bDone = b.status === 'Resolved' || b.status === 'Pending Verification';
      if (aDone !== bDone) return aDone ? 1 : -1;
      // Then severity urgency
      const sevDiff = (SEVERITY_WEIGHT[b.severity] || 2) - (SEVERITY_WEIGHT[a.severity] || 2);
      if (sevDiff !== 0) return sevDiff;
      // Then nearest Haversine distance
      if (workerGps) {
        const dA = haversineMeters(workerGps.lat, workerGps.lng, a.latitude, a.longitude) ?? 999999;
        const dB = haversineMeters(workerGps.lat, workerGps.lng, b.latitude, b.longitude) ?? 999999;
        return dA - dB;
      }
      return 0;
    });
  }, [complaints, workerGps]);

  const handleStartWork = async ticket => {
    setActionError(null);
    try {
      await api.updateWorkerStatus(ticket.id, 'In Progress', 'Field engineer arrived on site and started work.');
      if (onRefresh) onRefresh();
    } catch (err) {
      setActionError(err.message || 'Failed to update status');
    }
  };

  const handleSubmitProof = async e => {
    e.preventDefault();
    if (!resolvingTicket || !afterImage || !afterLocation) return;
    setSubmitting(true);
    setActionError(null);
    const notesVal = workNotes.trim() || 'On-site repair completed with geofenced live proof.';

    if (!navigator.onLine) {
      await enqueueOfflineItem({
        type: 'worker_resolution',
        complaintId: resolvingTicket.id,
        base64Image: afterImage,
        filename: `after-${resolvingTicket.id}-${Date.now()}.jpg`,
        payload: { afterLocation, notes: notesVal }
      });
      setResolvingTicket(null);
      setAiRepairResult(null);
      setAiRepairChecking(false);
      setSubmitting(false);
      if (onOfflineQueued) onOfflineQueued();
      if (onRefresh) onRefresh();
      return;
    }

    try {
      const uploaded = await api.uploadImage(afterImage, `after-${resolvingTicket.id}-${Date.now()}.jpg`, {
        isAfterProof: true,
        issueTitle: resolvingTicket.issueTitle,
        category: resolvingTicket.category
      });
      await api.submitWorkerResolution(resolvingTicket.id, {
        afterImageUrl: uploaded.url,
        afterLocation,
        notes: notesVal,
        resolutionMediaHash: uploaded.mediaHash || null
      });
      setResolvingTicket(null);
      setAfterImage(null);
      setAfterLocation(null);
      setWorkNotes('');
      if (onRefresh) onRefresh();
    } catch (err) {
      if (!navigator.onLine || err.name === 'TypeError') {
        await enqueueOfflineItem({
          type: 'worker_resolution',
          complaintId: resolvingTicket.id,
          base64Image: afterImage,
          filename: `after-${resolvingTicket.id}-${Date.now()}.jpg`,
          payload: { afterLocation, notes: notesVal }
        });
        setResolvingTicket(null);
        setAiRepairResult(null);
        setAiRepairChecking(false);
        if (onOfflineQueued) onOfflineQueued();
        if (onRefresh) onRefresh();
        return;
      }
      setActionError(err.message || 'Geofence or upload validation failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#0F2D52] rounded-xl p-5 sm:p-6 text-white border border-[#1a4070] shadow-sm">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold mb-2">
          <Wrench className="w-3.5 h-3.5" />
          Field Engineer Mobile Dispatch Portal
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
          Assigned Field Jobs ({sortedJobs.length})
        </h1>
        <p className="text-xs text-slate-300 mt-1">
          Logged in as <strong>{user?.name}</strong> • Reopened &amp; high-urgency jobs appear first. Live After-photos require ≤50m site geofence.
        </p>
      </div>

      {actionError && (
        <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {sortedJobs.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No jobs currently assigned to your field engineer account.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedJobs.map(job => {
            const statusBadge = getStatusBadge(job.status);
            const severityBadge = getSeverityBadge(job.severity);
            const distM = workerGps ? haversineMeters(workerGps.lat, workerGps.lng, job.latitude, job.longitude) : null;
            const canSubmitProof = ['Assigned', 'In Progress', 'Reopened'].includes(job.status);

            return (
              <div
                key={job.id}
                className={`bg-white dark:bg-slate-800 rounded-2xl border p-4 shadow-sm space-y-3 ${
                  job.status === 'Reopened'
                    ? 'border-rose-400 dark:border-rose-700 ring-1 ring-rose-400/30'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{job.id}</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${severityBadge.bg}`}>
                      {job.severity}
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.bg}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                      {job.status}
                    </span>
                  </div>
                </div>

                {job.status === 'Reopened' && job.reopenReason && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
                    <strong className="block text-[10px] uppercase tracking-wider">Citizen Reopen Reason:</strong>
                    {job.reopenReason}
                  </div>
                )}

                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{job.issueTitle}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{job.address} • {job.ward}</p>
                  {distM != null && (
                    <p className="text-[11px] font-mono text-sky-600 dark:text-sky-400 mt-1">
                      Distance from you: {distM < 1000 ? `${distM}m` : `${(distM / 1000).toFixed(2)} km`}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${job.latitude},${job.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5 text-sky-600" /> Navigate
                  </a>

                  {['Assigned', 'Reopened'].includes(job.status) && (
                    <button
                      type="button"
                      onClick={() => handleStartWork(job)}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5" /> Start Work
                    </button>
                  )}

                  {canSubmitProof && (
                    <button
                      type="button"
                      onClick={() => {
                        setResolvingTicket(job);
                        setAfterImage(null);
                        setAfterLocation(null);
                        setWorkNotes('');
                        setActionError(null);
                        setAiRepairResult(null);
                        setAiRepairChecking(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" /> Submit After-Photo
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectComplaint && onSelectComplaint(job)}
                    className="ml-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Details
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Geofenced Resolution Modal */}
      {resolvingTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b dark:border-slate-700 pb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Submit Geofenced Repair Proof</h3>
                <p className="text-[11px] text-slate-500 font-mono">{resolvingTicket.id} • Must be ≤50m from site</p>
              </div>
              <button type="button" onClick={() => setResolvingTicket(null)} className="text-slate-400 hover:text-slate-600 text-sm">
                ✕
              </button>
            </div>

            {actionError && (
              <div className="p-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-xl text-xs">
                {actionError}
              </div>
            )}

            <form onSubmit={handleSubmitProof} className="space-y-3 text-xs">
              {afterImage ? (
                <div className="relative rounded-xl overflow-hidden aspect-[16/9] border border-slate-200 bg-black">
                  <img src={afterImage} alt="After Repair Proof" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setShowLiveCamera(true)}
                    className="absolute bottom-2 right-2 px-2.5 py-1 bg-black/80 text-white text-[11px] rounded-lg"
                  >
                    Retake Live Photo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowLiveCamera(true)}
                  className="w-full py-4 px-4 bg-emerald-50 dark:bg-emerald-950/40 border-2 border-dashed border-emerald-400 rounded-xl text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4" /> Capture Live Geotagged After-Photo (No Gallery)
                </button>
              )}

              {afterLocation && (
                <div className="p-2.5 bg-slate-50 dark:bg-slate-900 rounded-xl font-mono text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>Captured: {afterLocation.latitude.toFixed(5)}°, {afterLocation.longitude.toFixed(5)}°</span>
                  <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                </div>
              )}

              {aiRepairChecking && (
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] text-indigo-700 dark:text-indigo-300">
                  AI is verifying the After-repair photo...
                </div>
              )}

              {!aiRepairChecking && aiRepairResult && aiRepairResult.isRepaired === false && (
                <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-[11px] text-red-700 dark:text-red-300 space-y-1">
                  <p className="font-bold">AI Repair Check Failed</p>
                  <p>{aiRepairResult.rejectionReason || 'Issue still appears unfixed in the photo. Please retake.'}</p>
                </div>
              )}

              {!aiRepairChecking && aiRepairResult && aiRepairResult.isRepaired !== false && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300">
                  <strong>AI Verified Repair:</strong> {aiRepairResult.whatIsInPhoto || 'Site appears repaired and clean.'}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Work Notes *</label>
                <textarea
                  required
                  rows={3}
                  value={workNotes}
                  onChange={e => setWorkNotes(e.target.value)}
                  placeholder="Describe repair completed on site..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || aiRepairChecking || !afterImage || aiRepairResult?.isRepaired === false}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-xl flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Verifying Geofence...' : 'Submit for Citizen Verification'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showLiveCamera && (
        <GeotagCamera
          liveOnly={true}
          onCapture={async data => {
            setAfterImage(data.imageUrl);
            setAfterLocation({ latitude: data.latitude, longitude: data.longitude });
            setShowLiveCamera(false);
            setAiRepairResult(null);
            if (navigator.onLine && resolvingTicket) {
              setAiRepairChecking(true);
              try {
                const res = await api.verifyRepairPhoto(
                  data.imageUrl,
                  resolvingTicket.issueTitle,
                  resolvingTicket.category
                );
                setAiRepairResult(res);
              } catch {
                // Non-blocking fallback
              } finally {
                setAiRepairChecking(false);
              }
            }
          }}
          onClose={() => setShowLiveCamera(false)}
          initialWard={resolvingTicket?.ward || 'Field Site'}
        />
      )}
    </div>
  );
}
