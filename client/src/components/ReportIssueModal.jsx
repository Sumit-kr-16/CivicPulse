import React, { useState } from 'react';
import {
  X,
  Camera,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ShieldCheck
} from 'lucide-react';
import IssueSelector from './IssueSelector';
import GeotagCamera from './GeotagCamera';
import InteractiveMap from './InteractiveMap';
import { api } from '../utils/api';
import { enqueueOfflineItem } from '../utils/offlineQueue';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { CITY_WARDS } from '../data/civicIssues';

export default function ReportIssueModal({ onClose, onSuccess, darkMode = false }) {
  const { user } = useAuth();
  const { region } = useLocationContext();

  const wardOptions = CITY_WARDS.filter(w => w !== 'All Wards');
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [description, setDescription] = useState('');
  const [ward, setWard] = useState(
    wardOptions.includes(user?.ward) ? user.ward : wardOptions[0]
  );
  const [address, setAddress] = useState(user?.address || region?.label || 'Near City Center');
  const [latitude, setLatitude] = useState(region?.lat || 21.1702);
  const [longitude, setLongitude] = useState(region?.lng || 72.8311);
  const [accuracy, setAccuracy] = useState(3.5);
  const [geotaggedImage, setGeotaggedImage] = useState(null);

  const [showCamera, setShowCamera] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [duplicateMatch, setDuplicateMatch] = useState(null);
  const [uploadedEvidenceUrl, setUploadedEvidenceUrl] = useState(null);

  // Handle capture from GeotagCamera component
  const handleCameraCapture = captureData => {
    setGeotaggedImage(captureData.imageUrl);
    setLatitude(captureData.latitude);
    setLongitude(captureData.longitude);
    setAccuracy(captureData.accuracy);
    if (captureData.address) {
      setAddress(captureData.address);
    }
    setShowCamera(false);
  };

  // Form Submission
  const handleSubmit = async e => {
    e.preventDefault();
    setError(null);

    if (!selectedIssue) {
      setError('Please select a civic issue from the catalog.');
      return;
    }
    if (!geotaggedImage) {
      setError('A geotagged photo of the issue is required for municipal verification.');
      return;
    }
    if (!address.trim()) {
      setError('Please enter the street address or location landmark.');
      return;
    }

    setSubmitting(true);
    setDuplicateMatch(null);
    const basePayload = {
      issueId: selectedIssue.id,
      issueTitle: selectedIssue.title,
      category: selectedIssue.category,
      department: selectedIssue.department,
      severity: selectedIssue.severity,
      description,
      ward,
      state: region?.state || '',
      city: region?.city || '',
      shardId: region?.shardId,
      address: address.trim(),
      latitude,
      longitude,
      accuracy,
      geotagVerified: true
    };

    if (!navigator.onLine) {
      await enqueueOfflineItem({
        type: 'complaint',
        base64Image: geotaggedImage,
        filename: `civic-${selectedIssue.id}-${Date.now()}.jpg`,
        payload: basePayload
      });
      setSubmitting(false);
      if (onSuccess) onSuccess({ id: 'OFFLINE-QUEUED', offline: true });
      if (onClose) onClose();
      return;
    }

    try {
      // 1. Upload geotagged image (with AI triage + privacy redaction)
      const uploadRes = await api.uploadImage(
        geotaggedImage,
        `civic-${selectedIssue.id}-${Date.now()}.jpg`
      );
      setUploadedEvidenceUrl(uploadRes.url);

      // 2. Submit complaint
      const payload = {
        ...basePayload,
        imageUrl: uploadRes.url,
        aiMetadata: uploadRes.aiMetadata || null
      };

      const result = await api.createComplaint(payload);
      if (onSuccess) onSuccess(result);
      if (onClose) onClose();
    } catch (err) {
      if (!navigator.onLine || err.name === 'TypeError') {
        await enqueueOfflineItem({
          type: 'complaint',
          base64Image: geotaggedImage,
          filename: `civic-${selectedIssue.id}-${Date.now()}.jpg`,
          payload: basePayload
        });
        if (onSuccess) onSuccess({ id: 'OFFLINE-QUEUED', offline: true });
        if (onClose) onClose();
        return;
      }
      if (err.status === 409 && err.matchingComplaint) {
        setDuplicateMatch({
          complaint: err.matchingComplaint,
          isOwnReport: Boolean(err.isOwnReport)
        });
      }
      setError(err.message || 'Failed to submit grievance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupportExisting = async () => {
    if (!duplicateMatch?.complaint?.id) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await api.supportComplaint(duplicateMatch.complaint.id, {
        evidenceImageUrl: uploadedEvidenceUrl,
        comment: description.trim()
      });
      if (onSuccess) onSuccess(updated);
      if (onClose) onClose();
    } catch (err) {
      setError(err.message || 'Failed to confirm existing issue');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
        <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-2xl overflow-hidden flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95 duration-200 transition-colors">
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/50">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-sky-600 text-white rounded-xl shadow-md shadow-sky-600/30">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  Report Civic Grievance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  File issue with auto-geotagged photographic evidence
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1 text-slate-900 dark:text-slate-100">
            {error && (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl flex items-center gap-2 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {duplicateMatch?.complaint && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-amber-900 dark:text-amber-200">
                    Nearby Active Ticket: {duplicateMatch.complaint.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200/70 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-semibold text-[10px]">
                    👍 {duplicateMatch.complaint.supporterCount || 1} Supporter(s) • {duplicateMatch.complaint.status}
                  </span>
                </div>
                <p className="text-amber-800 dark:text-amber-300">
                  {duplicateMatch.complaint.issueTitle} — {duplicateMatch.complaint.address}
                </p>
                {!duplicateMatch.isOwnReport && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSupportExisting}
                    className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold transition-colors"
                  >
                    {submitting ? 'Confirming...' : 'Confirm & Upvote Existing Issue'}
                  </button>
                )}
              </div>
            )}

            {/* 1. Civic Issue Selector (150+ options) */}
            <IssueSelector
              selectedIssue={selectedIssue}
              onSelectIssue={setSelectedIssue}
            />

            {/* 2. Geotagged Photo Capture Area */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Geotagged Issue Photo <span className="text-red-500">*</span>
              </label>

              {geotaggedImage ? (
                /* Captured Geotagged Image Preview */
                <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-[16/9] bg-slate-950 group">
                  <img
                    src={geotaggedImage}
                    alt="Geotag Preview"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2.5 left-2.5 bg-slate-900/90 text-emerald-400 text-xs font-mono px-3 py-1 rounded-full border border-slate-700 flex items-center gap-1.5 backdrop-blur-md">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" /> GEOTAG VERIFIED & STAMPED
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCamera(true)}
                    className="absolute bottom-2.5 right-2.5 px-3 py-1.5 bg-slate-900/90 hover:bg-black text-white text-xs font-semibold rounded-lg border border-slate-700 backdrop-blur-md transition-colors flex items-center gap-1.5 shadow"
                  >
                    <Camera className="w-3.5 h-3.5" /> Retake Photo
                  </button>
                </div>
              ) : (
                /* Trigger to open Geotag Camera */
                <div
                  onClick={() => setShowCamera(true)}
                  className="border-2 border-dashed border-sky-300 dark:border-sky-700 hover:border-sky-500 dark:hover:border-sky-500 bg-sky-50/50 dark:bg-sky-950/20 hover:bg-sky-50/90 dark:hover:bg-sky-950/40 transition-all rounded-2xl p-6 text-center cursor-pointer group"
                >
                  <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-lg shadow-sky-600/30 group-hover:scale-110 transition-transform">
                    <Camera className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                    Open Geotagging Camera
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                    Auto-captures live GPS coordinates, altitude, timestamp & municipal watermark
                    directly on the photo canvas.
                  </p>
                  <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-white dark:bg-slate-800 px-3 py-1 rounded-full border border-sky-200 dark:border-sky-800 shadow-sm">
                    <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> Tap to Launch Camera
                  </div>
                </div>
              )}
            </div>

            {/* 3. Address & GPS Location Details */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Municipal Ward <span className="text-red-500">*</span>
                </label>
                <select
                  value={ward}
                  onChange={e => setWard(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  {wardOptions.map(w => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Location Address / Landmark <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  placeholder="e.g. Near Metro Pillar 124, 100 Feet Road"
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  GPS Coordinates & Fine-tuning
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-700 dark:text-slate-300 truncate">
                    {latitude.toFixed(5)}°N, {longitude.toFixed(5)}°E (±{accuracy}m)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMapPicker(!showMapPicker)}
                    className="px-3 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors border border-slate-200 dark:border-slate-600"
                  >
                    <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    {showMapPicker ? 'Hide Pin' : 'Fine-tune Pin'}
                  </button>
                </div>
              </div>
            </div>

            {/* Map Picker (collapsible) */}
            {showMapPicker && (
              <div className="space-y-1.5 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-medium">Click or drag pin to adjust exact location:</span>
                  <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
                    {latitude.toFixed(5)}, {longitude.toFixed(5)}
                  </span>
                </div>
                <InteractiveMap
                  center={[latitude, longitude]}
                  zoom={16}
                  pickerMode={true}
                  selectedLocation={{ lat: latitude, lng: longitude }}
                  onLocationSelect={loc => {
                    setLatitude(loc.lat);
                    setLongitude(loc.lng);
                  }}
                  height="220px"
                  darkMode={darkMode}
                />
              </div>
            )}

            {/* Detailed Description */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Grievance Description (Optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Explain the issue details, hazard level, how long it has been present..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900"
              />
            </div>

            {/* Citizen Info Pill */}
            <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center text-xs">
                  {user?.name?.[0] || 'C'}
                </div>
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">{user?.name || 'Citizen'}</p>
                  <p className="text-[11px] text-slate-400">{user?.phone || user?.email}</p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Verified Citizen ID
              </span>
            </div>
          </form>

          {/* Footer Submit */}
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/50 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-sky-600/30 flex items-center gap-1.5"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Registering Grievance...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Submit Grievance
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Geotag Camera Viewport Overlay */}
      {showCamera && (
        <GeotagCamera
          onCapture={handleCameraCapture}
          onClose={() => setShowCamera(false)}
        />
      )}
    </>
  );
}
