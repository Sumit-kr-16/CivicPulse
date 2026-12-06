import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Camera,
  MapPin,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  Mic,
  MicOff,
  Type,
  Languages
} from 'lucide-react';
import IssueSelector from './IssueSelector';
import GeotagCamera from './GeotagCamera';
import InteractiveMap from './InteractiveMap';
import { api } from '../utils/api';
import { enqueueOfflineItem } from '../utils/offlineQueue';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { useLanguage } from '../context/LanguageContext';
import { CITY_WARDS } from '../data/civicIssues';

const INDIAN_VOICE_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'bn-IN', label: 'বাংলা (Bengali)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
  { code: 'mr-IN', label: 'मराठी (Marathi)' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { code: 'gu-IN', label: 'ગુજરાતી (Gujarati)' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml-IN', label: 'മലയാളം (Malayalam)' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ (Punjabi)' },
  { code: 'ur-IN', label: 'اردو (Urdu)' },
  { code: 'or-IN', label: 'ଓଡ଼ିଆ (Odia)' },
  { code: 'as-IN', label: 'অসমীয়া (Assamese)' }
];

export default function ReportIssueModal({ onClose, onSuccess, darkMode = false, initialCapture = null }) {
  const { user } = useAuth();
  const { region } = useLocationContext();
  const { currentLanguage } = useLanguage();

  const wardOptions = CITY_WARDS.filter(w => w !== 'All Wards');
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [severityOverride, setSeverityOverride] = useState(null);
  const [description, setDescription] = useState('');
  const [ward, setWard] = useState(
    wardOptions.includes(user?.ward) ? user.ward : wardOptions[0]
  );
  const [address, setAddress] = useState(initialCapture?.address || user?.address || region?.label || 'Near City Center');
  const [latitude, setLatitude] = useState(initialCapture?.latitude ?? region?.lat ?? 21.1702);
  const [longitude, setLongitude] = useState(initialCapture?.longitude ?? region?.lng ?? 72.8311);
  const [accuracy, setAccuracy] = useState(initialCapture?.accuracy ?? 3.5);
  const [geotaggedImage, setGeotaggedImage] = useState(initialCapture?.imageUrl || null);

  const [showCamera, setShowCamera] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [duplicateMatch, setDuplicateMatch] = useState(null);
  const [uploadedEvidenceUrl, setUploadedEvidenceUrl] = useState(null);
  const [aiDetecting, setAiDetecting] = useState(false);
  const [aiDetection, setAiDetection] = useState(null);

  // Description Input Mode: 'text' | 'voice'
  const [inputMode, setInputMode] = useState('text');
  const [voiceLang, setVoiceLang] = useState(
    currentLanguage?.speechCode && currentLanguage.speechCode !== 'en-IN'
      ? currentLanguage.speechCode
      : 'hi-IN'
  );
  const [isRecording, setIsRecording] = useState(false);
  const [rawTranscript, setRawTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [nlpProcessing, setNlpProcessing] = useState(false);
  const [nlpEngine, setNlpEngine] = useState(null);
  const [voiceError, setVoiceError] = useState(null);
  const recognitionRef = useRef(null);

  const runAiDetection = async (imageUrl, issue = selectedIssue) => {
    if (!navigator.onLine || !imageUrl) return;
    setAiDetecting(true);
    setAiDetection(null);
    try {
      const res = await api.detectCivicIssue(
        imageUrl,
        issue?.title || '',
        issue?.category || '',
        issue?.id || ''
      );
      setAiDetection(res);
    } catch {
      // Non-blocking AI preview
    } finally {
      setAiDetecting(false);
    }
  };

  useEffect(() => {
    if (initialCapture?.imageUrl) {
      runAiDetection(initialCapture.imageUrl, selectedIssue);
    }
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  useEffect(() => {
    setSeverityOverride(null);
    if (geotaggedImage) {
      runAiDetection(geotaggedImage, selectedIssue);
    }
  }, [selectedIssue?.id]);

  const runNlpRefine = async textToRefine => {
    const cleanText = String(textToRefine || '').trim();
    if (!cleanText) return;
    setNlpProcessing(true);
    setVoiceError(null);
    const langObj = INDIAN_VOICE_LANGUAGES.find(l => l.code === voiceLang) || INDIAN_VOICE_LANGUAGES[0];
    try {
      const res = await api.normalizeVoiceDescription({
        transcript: cleanText,
        languageCode: langObj.code,
        languageName: langObj.label,
        issueTitle: selectedIssue?.title || ''
      });
      if (res?.normalizedDescription) {
        setDescription(res.normalizedDescription);
        setNlpEngine(res.engine || 'nlp');
      }
    } catch (err) {
      setDescription(cleanText);
      setVoiceError(err.message || 'NLP refinement unavailable; raw transcript kept.');
    } finally {
      setNlpProcessing(false);
    }
  };

  const toggleVoiceRecording = () => {
    setVoiceError(null);
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsRecording(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Live microphone speech recognition is not supported in this browser. Type or paste regional text below and click "Refine with NLP".');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.continuous = true;
    recognition.interimResults = true;

    let finalBuffer = rawTranscript ? `${rawTranscript.trim()} ` : '';

    recognition.onresult = event => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalBuffer += `${piece} `;
        } else {
          interim += piece;
        }
      }
      setRawTranscript(finalBuffer.trim());
      setInterimTranscript(interim);
    };

    recognition.onerror = e => {
      setVoiceError(`Microphone error: ${e.error || 'permission denied'}`);
      setIsRecording(false);
    };

    recognition.onend = () => {
      setIsRecording(false);
      setInterimTranscript('');
      const finalText = finalBuffer.trim();
      if (finalText) {
        setRawTranscript(finalText);
        runNlpRefine(finalText);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  };

  // Handle capture from GeotagCamera component
  const handleCameraCapture = async captureData => {
    setGeotaggedImage(captureData.imageUrl);
    setLatitude(captureData.latitude);
    setLongitude(captureData.longitude);
    setAccuracy(captureData.accuracy);
    if (captureData.address) {
      setAddress(captureData.address);
    }
    setShowCamera(false);
    await runAiDetection(captureData.imageUrl, selectedIssue);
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
    if (aiDetection?.isValidCivicPhoto === false || aiDetection?.matchesReportedIssue === false) {
      setError(aiDetection.rejectionReason || 'AI could not verify that this photo matches the reported civic issue. Please retake a matching photo or select the right issue.');
      return;
    }
    if (!address.trim()) {
      setError('Please enter the street address or location landmark.');
      return;
    }

    setSubmitting(true);
    setDuplicateMatch(null);
    const effectiveSeverity = severityOverride || selectedIssue.severity || 'Medium';
    const basePayload = {
      issueId: selectedIssue.id,
      issueTitle: selectedIssue.title,
      category: selectedIssue.category,
      department: selectedIssue.department,
      severity: effectiveSeverity,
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
        `civic-${selectedIssue.id}-${Date.now()}.jpg`,
        {
          issueId: selectedIssue?.id || '',
          issueTitle: selectedIssue?.title || '',
          category: selectedIssue?.category || ''
        }
      );
      setUploadedEvidenceUrl(uploadRes.url);

      // 2. Submit complaint
      const payload = {
        ...basePayload,
        imageUrl: uploadRes.url,
        mediaHash: uploadRes.mediaHash || null,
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

              {aiDetecting && (
                <div className="mt-2 p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-pulse" />
                  AI is inspecting the photo &amp; verifying it matches your selected issue...
                </div>
              )}

              {!aiDetecting && aiDetection && (aiDetection.isValidCivicPhoto === false || aiDetection.matchesReportedIssue === false) && (
                <div className="mt-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      {aiDetection.isValidCivicPhoto === false
                        ? 'AI Rejected Photo (Not a Valid Civic Photo)'
                        : 'AI Mismatch: Photo Does Not Match Selected Issue'}
                    </span>
                    <button
                      type="button"
                      onClick={() => runAiDetection(geotaggedImage, selectedIssue)}
                      className="px-2 py-0.5 rounded-md bg-red-100 hover:bg-red-200 dark:bg-red-900/60 text-red-800 dark:text-red-200 font-semibold text-[11px]"
                    >
                      Re-check
                    </button>
                  </div>
                  {aiDetection.whatIsInPhoto && (
                    <p className="text-[11px] text-red-800 dark:text-red-200">
                      <strong>AI sees:</strong> {aiDetection.whatIsInPhoto}
                    </p>
                  )}
                  <p className="text-[11px] text-red-700 dark:text-red-300 leading-relaxed">
                    {aiDetection.rejectionReason ||
                      'This photo does not match the reported civic issue. Please retake a clear photo of the issue or choose the matching issue above.'}
                  </p>
                </div>
              )}

              {!aiDetecting && aiDetection && aiDetection.verificationUnavailable && (
                <div className="mt-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    AI Vision service was busy. Click Re-check to verify photo match.
                  </span>
                  <button
                    type="button"
                    onClick={() => runAiDetection(geotaggedImage, selectedIssue)}
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] flex-shrink-0"
                  >
                    Re-check
                  </button>
                </div>
              )}

              {!aiDetecting && aiDetection && !aiDetection.verificationUnavailable && aiDetection.isValidCivicPhoto !== false && aiDetection.matchesReportedIssue !== false && (
                <div className="mt-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      {aiDetection.detectedClass
                        ? `AI Verified: ${aiDetection.detectedClass} (Matches Issue)`
                        : 'AI Verified: Photo Matches Reported Issue'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {aiDetection.confidence != null && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                          {Math.round(aiDetection.confidence * 100)}%
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => runAiDetection(geotaggedImage, selectedIssue)}
                        className="px-2 py-0.5 rounded-md bg-white/80 hover:bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 font-semibold text-[11px]"
                      >
                        Re-check
                      </button>
                    </div>
                  </div>
                  {aiDetection.whatIsInPhoto && (
                    <p className="text-[11px] text-emerald-800 dark:text-emerald-200">
                      <strong>AI sees:</strong> {aiDetection.whatIsInPhoto}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                    <span>
                      Category: <strong>{aiDetection.suggestedCategory}</strong> • Severity:{' '}
                      <strong>{aiDetection.suggestedSeverity}</strong>
                      {severityOverride && (
                        <span className="ml-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                          (Applied: {severityOverride})
                        </span>
                      )}
                    </span>
                    {aiDetection.suggestedSeverity &&
                      aiDetection.suggestedSeverity !== (severityOverride || selectedIssue?.severity || 'Medium') && (
                        <button
                          type="button"
                          onClick={() => setSeverityOverride(aiDetection.suggestedSeverity)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors"
                        >
                          Apply {aiDetection.suggestedSeverity}
                        </button>
                      )}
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

            {/* Detailed Description (Text Input or Indian-Language Voice + NLP) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Grievance Description (Optional)
                </label>
                <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecording) toggleVoiceRecording();
                      setInputMode('text');
                    }}
                    className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all ${
                      inputMode === 'text'
                        ? 'bg-[#003366] dark:bg-sky-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Type className="w-3 h-3" />
                    Text Input
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('voice')}
                    className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all ${
                      inputMode === 'voice'
                        ? 'bg-[#003366] dark:bg-sky-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    Voice Input (NLP)
                  </button>
                </div>
              </div>

              {inputMode === 'voice' && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1">
                      <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        <Languages className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        Select Indian Language
                      </label>
                      <select
                        value={voiceLang}
                        onChange={e => setVoiceLang(e.target.value)}
                        disabled={isRecording}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      >
                        {INDIAN_VOICE_LANGUAGES.map(lang => (
                          <option key={lang.code} value={lang.code}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end gap-2 pt-1 sm:pt-4">
                      <button
                        type="button"
                        onClick={toggleVoiceRecording}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                          isRecording
                            ? 'bg-red-600 hover:bg-red-500 text-white animate-pulse'
                            : 'bg-[#E65100] hover:bg-[#cf4900] text-white'
                        }`}
                      >
                        {isRecording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        {isRecording ? 'Stop & Process' : 'Start Speaking'}
                      </button>

                      <button
                        type="button"
                        disabled={nlpProcessing || !rawTranscript.trim()}
                        onClick={() => runNlpRefine(rawTranscript)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#003366] hover:bg-[#002244] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1"
                        title="Normalize and translate transcript with NLP"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {nlpProcessing ? 'Refining...' : 'Refine NLP'}
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={isRecording && interimTranscript ? `${rawTranscript} ${interimTranscript}`.trim() : rawTranscript}
                    onChange={e => setRawTranscript(e.target.value)}
                    placeholder="Spoken transcript appears here (or type/paste regional text to refine with NLP)..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500"
                  />

                  {nlpEngine && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Normalized via {nlpEngine === 'gemini-nlp' ? 'Gemini Multilingual NLP' : 'CivicPulse Multilingual NLP'}
                    </p>
                  )}

                  {voiceError && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      {voiceError}
                    </p>
                  )}
                </div>
              )}

              <textarea
                rows={3}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={
                  inputMode === 'voice'
                    ? 'Your NLP-refined grievance description will appear here (editable)...'
                    : 'Explain the issue details, hazard level, how long it has been present...'
                }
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
              disabled={submitting || aiDetecting || aiDetection?.isValidCivicPhoto === false || aiDetection?.matchesReportedIssue === false}
              className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-sky-600/30 flex items-center gap-1.5"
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
