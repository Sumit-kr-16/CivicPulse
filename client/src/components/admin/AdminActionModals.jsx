import React from 'react';
import { CheckCircle2, Camera } from 'lucide-react';
import GeotagCamera from '../GeotagCamera';

export default function AdminActionModals({
  updatingComplaint,
  setUpdatingComplaint,
  newStatus,
  setNewStatus,
  actionTitle,
  setActionTitle,
  actionComment,
  setActionComment,
  handleStatusSubmit,
  resolvingComplaint,
  setResolvingComplaint,
  resolutionNotes,
  setResolutionNotes,
  resolutionImage,
  setResolutionImage,
  showResolutionCamera,
  setShowResolutionCamera,
  resolutionGps,
  setResolutionGps,
  handleResolutionSubmit,
  isSubmitting,
  adminActionError
}) {
  return (
    <>
      {updatingComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b dark:border-slate-700 pb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Update Grievance Status</h3>
                <span className="text-xs text-slate-400 font-mono">{updatingComplaint.id}</span>
              </div>
              <button onClick={() => setUpdatingComplaint(null)} className="text-slate-400 hover:text-slate-600 text-sm">
                ✕
              </button>
            </div>

            <form onSubmit={handleStatusSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Status Target</label>
                <select
                  value={newStatus}
                  onChange={e => setNewStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
                >
                  <option value="Under Review">Under Review</option>
                  <option value="In Progress">In Progress (Dispatch Crew)</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Action Title</label>
                <input
                  type="text"
                  placeholder="e.g. Dispatched Road Paving Crew"
                  value={actionTitle}
                  onChange={e => setActionTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Administrative Notes</label>
                <textarea
                  rows={3}
                  placeholder="Material indent #, vehicle deployed, expected completion time..."
                  value={actionComment}
                  onChange={e => setActionComment(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUpdatingComplaint(null)} className="px-3 py-2 text-slate-500 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl">
                  {isSubmitting ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resolvingComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b dark:border-slate-700 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-lg">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    Close Task &amp; Certify Resolution
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Reference: {resolvingComplaint.id} • {resolvingComplaint.issueTitle}
                </p>
              </div>
              <button onClick={() => setResolvingComplaint(null)} className="text-slate-400 hover:text-slate-600 text-sm">
                ✕
              </button>
            </div>

            {adminActionError && (
              <div className="p-2.5 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 rounded-xl text-xs">
                {adminActionError}
              </div>
            )}

            <form onSubmit={handleResolutionSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  Resolution Proof Photo <span className="text-red-500">*</span>
                </label>

                {resolutionImage ? (
                  <div className="relative rounded-xl overflow-hidden aspect-[16/9] border border-slate-200 bg-black">
                    <img src={resolutionImage} alt="Resolution Geotag" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setResolutionImage(null)}
                      className="absolute bottom-2 right-2 px-2.5 py-1 bg-black/80 hover:bg-black text-white text-[11px] rounded-lg"
                    >
                      Remove Photo
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowResolutionCamera(true)}
                    className="w-full py-3 px-4 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Camera className="w-4 h-4 text-sky-600" />
                    Snap Geotagged Resolution Photo (Required)
                  </button>
                )}
              </div>

              <div>
                <label className="block font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Field Inspection &amp; Repair Remarks <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={resolutionNotes}
                  onChange={e => setResolutionNotes(e.target.value)}
                  placeholder="e.g. Repair completed, site inspected, tested and certified clean."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-medium focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 rounded-xl flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <span>Site GPS: {resolutionGps.lat.toFixed(5)}°N, {resolutionGps.lng.toFixed(5)}°E</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-bold">MUNICIPAL CERTIFIED</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-slate-700">
                <button type="button" onClick={() => setResolvingComplaint(null)} className="px-4 py-2 text-slate-600 dark:text-slate-400 font-semibold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-md shadow-emerald-600/30 flex items-center gap-1.5"
                >
                  {isSubmitting ? 'Finalizing & Closing...' : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Close &amp; Certify Grievance
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showResolutionCamera && (
        <GeotagCamera
          onCapture={data => {
            setResolutionImage(data.imageUrl);
            setResolutionGps({ lat: data.latitude, lng: data.longitude });
            setShowResolutionCamera(false);
          }}
          onClose={() => setShowResolutionCamera(false)}
          initialWard={resolvingComplaint?.ward || 'Central Municipal Zone'}
        />
      )}
    </>
  );
}
