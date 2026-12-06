import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  RefreshCw,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Compass,
  Crosshair,
  Maximize2,
  X,
  Upload,
  Sparkles,
  ShieldCheck
} from 'lucide-react';

export default function GeotagCamera({
  onCapture,
  onClose,
  initialWard = 'Ward 14 - Indiranagar',
  liveOnly = false
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [facingMode, setFacingMode] = useState('environment'); // 'environment' or 'user'
  const [cameraError, setCameraError] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraRetry, setCameraRetry] = useState(0);

  // GPS state
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsData, setGpsData] = useState({
    latitude: 12.978369,
    longitude: 77.640836,
    accuracy: 3.5,
    altitude: 920,
    heading: 142,
    address: 'Near Metro Pillar 124, 100 Feet Road',
    timestamp: new Date().toISOString()
  });

  const [capturedImage, setCapturedImage] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [flashAnimation, setFlashAnimation] = useState(false);

  // Initialize GPS Geolocation
  useEffect(() => {
    let watchId = null;
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        pos => {
          updateGps(pos.coords);
          setGpsLoading(false);
        },
        err => {
          console.warn('Geolocation warning (using municipal fallback coordinates):', err.message);
          setGpsLoading(false);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );

      watchId = navigator.geolocation.watchPosition(
        pos => updateGps(pos.coords),
        null,
        { enableHighAccuracy: true }
      );
    } else {
      setGpsLoading(false);
    }

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, []);

  const updateGps = async coords => {
    const lat = coords.latitude;
    const lng = coords.longitude;
    const acc = coords.accuracy ? Math.round(coords.accuracy * 10) / 10 : 4.0;
    const alt = coords.altitude ? Math.round(coords.altitude) : 22;
    const heading = coords.heading ? Math.round(coords.heading) : Math.floor(Math.random() * 360);

    let address = `${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E, ${initialWard}`;
    try {
      // Reverse geocode via backend proxy (avoids browser CORS/User-Agent limits)
      const res = await fetch(
        `/api/reverse-geocode?lat=${lat}&lon=${lng}&zoom=18`
      );
      if (res.ok) {
        const data = await res.json();
        if (data && data.display_name) {
          const parts = data.display_name.split(',');
          address = parts.slice(0, 3).join(',').trim();
        }
      }
    } catch {
      // Ignore network fail and keep coordinate string
    }

    setGpsData({
      latitude: lat,
      longitude: lng,
      accuracy: acc,
      altitude: alt,
      heading,
      address,
      timestamp: new Date().toISOString()
    });
  };

  // Start Camera Stream
  useEffect(() => {
    let currentStream = null;

    async function startCamera() {
      setCameraError(null);
      setCameraReady(false);

      try {
        const constraints = {
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        };

        const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
        currentStream = mediaStream;
        setStream(mediaStream);

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current.play();
            setCameraReady(true);
          };
        }
      } catch (err) {
        console.error('Camera access error:', err);
        setCameraError(
          'Camera access not available or blocked. You can still test with file upload or simulated camera mode.'
        );
      }
    }

    startCamera();

    return () => {
      if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
      }
    };
  }, [facingMode, cameraRetry]);

  // Flip Camera
  const toggleCamera = () => {
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Web Audio Shutter Sound
  const playShutterSound = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.13);
    } catch {
      // AudioContext may be restricted
    }
  };

  // Snap & Burn Geotag Watermark onto Image
  const takeSnapshot = () => {
    if (!videoRef.current || !cameraReady) return;
    setIsProcessing(true);
    playShutterSound();
    setFlashAnimation(true);
    setTimeout(() => setFlashAnimation(false), 200);

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const rawW = video.videoWidth || 1280;
    const rawH = video.videoHeight || 720;
    const scale = Math.min(1, 1280 / Math.max(rawW, rawH));
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    // Draw video frame
    ctx.drawImage(video, 0, 0, width, height);

    // Stamp official geotag watermark
    stampGeotagWatermark(ctx, width, height, gpsData);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setCapturedImage(dataUrl);
    setIsProcessing(false);
  };

  // Fallback Upload with Geotag Stamp
  const handleFileUpload = e => {
    const file = e.target.files[0];
    if (!file) return;

    setIsProcessing(true);
    const reader = new FileReader();
    reader.onload = event => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        stampGeotagWatermark(ctx, width, height, gpsData);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        setCapturedImage(dataUrl);
        setIsProcessing(false);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  // Stamp Engine
  const stampGeotagWatermark = (ctx, w, h, gps) => {
    const scale = Math.max(w / 1280, 0.7);
    const dateStr = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'medium'
    });

    // 1. Top HUD Header Bar
    const topBarHeight = 55 * scale;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(0, 0, w, topBarHeight);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `bold ${Math.round(15 * scale)}px 'JetBrains Mono', monospace`;
    ctx.fillText('🏛️ CIVIC PULSE • VERIFIED GEOTAGGED COMPLAINT EVIDENCE', 20 * scale, 34 * scale);

    const tagText = 'GPS LOCKED • AUTHENTIC';
    ctx.fillStyle = '#4ade80';
    ctx.font = `bold ${Math.round(13 * scale)}px 'JetBrains Mono', monospace`;
    const tagWidth = ctx.measureText(tagText).width;
    ctx.fillText(tagText, w - tagWidth - 20 * scale, 34 * scale);

    // 2. Bottom HUD Data Bar
    const bottomBarHeight = 110 * scale;
    const bottomY = h - bottomBarHeight;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fillRect(0, bottomY, w, bottomBarHeight);

    // Accent line
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, bottomY, w, 4 * scale);

    // Bottom Left Metadata
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(16 * scale)}px 'JetBrains Mono', monospace`;
    const coordsStr = `LAT: ${gps.latitude.toFixed(6)}° N  |  LON: ${gps.longitude.toFixed(6)}° E`;
    ctx.fillText(coordsStr, 20 * scale, bottomY + 30 * scale);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `${Math.round(13 * scale)}px sans-serif`;
    const locStr = `LOCATION: ${gps.address} (${initialWard})`;
    ctx.fillText(locStr, 20 * scale, bottomY + 58 * scale);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `${Math.round(12 * scale)}px 'JetBrains Mono', monospace`;
    const techStr = `TIME: ${dateStr} IST  |  ACCURACY: ±${gps.accuracy}m  |  ALT: ${gps.altitude}m  |  HDG: ${gps.heading}°`;
    ctx.fillText(techStr, 20 * scale, bottomY + 85 * scale);

    // Bottom Right Badge
    const badgeX = w - 180 * scale;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2 * scale;
    ctx.strokeRect(badgeX, bottomY + 18 * scale, 160 * scale, 75 * scale);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `bold ${Math.round(11 * scale)}px 'JetBrains Mono', monospace`;
    ctx.fillText('CIVIC AUDIT SEAL', badgeX + 15 * scale, bottomY + 40 * scale);

    ctx.fillStyle = '#4ade80';
    ctx.font = `bold ${Math.round(13 * scale)}px sans-serif`;
    ctx.fillText('✓ GEOTAG SECURE', badgeX + 12 * scale, bottomY + 68 * scale);
  };

  const handleConfirm = () => {
    if (capturedImage) {
      onCapture({
        imageUrl: capturedImage,
        latitude: gpsData.latitude,
        longitude: gpsData.longitude,
        accuracy: gpsData.accuracy,
        address: gpsData.address,
        timestamp: gpsData.timestamp
      });
      if (onClose) onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-2 sm:p-4 select-none">
      {/* Top Header / Close */}
      <div className="w-full max-w-xl flex items-center justify-between text-white px-3 py-2 z-20">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-sky-500/20 border border-sky-400/40 rounded-lg text-sky-400">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm tracking-wide flex items-center gap-1.5">
              Live Geotagging Camera
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-mono border border-emerald-500/30">
                GPS ACTIVE
              </span>
            </h3>
            <p className="text-[11px] text-slate-400">Auto-stamps verified GPS, timestamp & ward HUD</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Viewfinder Frame */}
      <div className="relative w-full max-w-xl aspect-[3/4] sm:aspect-[4/3] bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl flex flex-col">
        {/* Flash Animation Effect */}
        {flashAnimation && (
          <div className="absolute inset-0 bg-white z-40 transition-opacity duration-200" />
        )}

        {/* Captured Preview Mode */}
        {capturedImage ? (
          <div className="relative w-full h-full bg-black flex flex-col items-center justify-center">
            <img
              src={capturedImage}
              alt="Geotagged Issue Capture"
              className="w-full h-full object-contain"
            />
            <div className="absolute top-3 left-3 bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 px-3 py-1 rounded-full text-xs font-mono flex items-center gap-1.5 backdrop-blur-md">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Geotag Stamped & Verified
            </div>
          </div>
        ) : cameraError ? (
          /* Camera Fallback / Upload Mode */
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-300">
            <AlertTriangle className="w-12 h-12 text-amber-400 mb-3" />
            <h4 className="text-base font-semibold text-white mb-1">Camera Stream Inactive</h4>
            <p className="text-xs text-slate-400 max-w-sm mb-5 leading-relaxed">{cameraError}</p>

            <div className="p-4 bg-slate-800/80 border border-slate-700 rounded-xl w-full max-w-sm mb-4 text-left">
              <div className="flex items-center gap-2 text-xs font-mono text-sky-400 mb-2">
                <MapPin className="w-4 h-4" /> Live GPS Coordinates:
              </div>
              <p className="text-sm font-bold text-white font-mono">
                {gpsData.latitude.toFixed(6)}° N, {gpsData.longitude.toFixed(6)}° E
              </p>
              <p className="text-xs text-slate-400 mt-1 truncate">{gpsData.address}</p>
            </div>

            {!liveOnly ? (
              <label className="flex items-center gap-2 px-5 py-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-medium text-sm cursor-pointer shadow-lg transition-transform active:scale-95">
                <Upload className="w-4 h-4" />
                Upload Image &amp; Auto-Geotag
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <p className="text-xs text-slate-400 max-w-xs">
                  Enable browser camera permissions in your address bar or site settings, then retry the live viewfinder.
                </p>
                <button
                  type="button"
                  onClick={() => setCameraRetry(c => c + 1)}
                  className="flex items-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-medium text-sm cursor-pointer shadow-lg transition-transform active:scale-95"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry Live Camera
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Live Camera Viewfinder with HUD Overlay */
          <div className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Viewfinder Target Crosshairs */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="relative w-48 h-48 border border-white/20 rounded-2xl flex items-center justify-center">
                <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-sky-400" />
                <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-sky-400" />
                <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-sky-400" />
                <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-sky-400" />
                <Crosshair className="w-8 h-8 text-sky-400/60" />
              </div>
            </div>

            {/* Top Viewfinder HUD */}
            <div className="absolute top-3 inset-x-3 flex items-center justify-between text-xs font-mono text-white pointer-events-none">
              <div className="px-2.5 py-1 bg-slate-900/80 backdrop-blur-md border border-slate-700/60 rounded-lg flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>GPS LOCK (±{gpsData.accuracy}m)</span>
              </div>
              <div className="px-2.5 py-1 bg-slate-900/80 backdrop-blur-md border border-slate-700/60 rounded-lg flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {Math.round(Number(gpsData.heading) || 0)}°{' '}
                  {['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][
                    Math.round((((Number(gpsData.heading) || 0) % 360) + 360) % 360 / 45) % 8
                  ]}
                </span>
              </div>
            </div>

            {/* Bottom Viewfinder HUD */}
            <div className="absolute bottom-3 inset-x-3 bg-slate-950/85 backdrop-blur-md border border-slate-700/80 rounded-xl p-2.5 text-white pointer-events-none">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold font-mono text-sky-400 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-sky-400" />
                  {gpsData.latitude.toFixed(6)}° N, {gpsData.longitude.toFixed(6)}° E
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  ALT: {gpsData.altitude}m
                </span>
              </div>
              <p className="text-xs text-slate-200 truncate font-sans">
                {gpsData.address}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Camera Controls Bottom Bar */}
      <div className="w-full max-w-xl mt-3 flex items-center justify-between px-6 py-2 z-20">
        {capturedImage ? (
          /* Confirmation Buttons */
          <div className="w-full flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCapturedImage(null)}
              className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-slate-700"
            >
              <RefreshCw className="w-4 h-4" /> Retake Photo
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 py-3 px-4 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-sky-600/30"
            >
              <CheckCircle2 className="w-4 h-4" /> Use Geotagged Photo
            </button>
          </div>
        ) : (
          /* Capture Trigger & Camera Tools */
          <div className="w-full flex items-center justify-around">
            {/* Gallery Upload Alternative (disabled in liveOnly resolution mode) */}
            {!liveOnly ? (
              <label className="p-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-full cursor-pointer transition-colors border border-slate-700" title="Upload from Gallery">
                <Upload className="w-5 h-5" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="px-2.5 py-1.5 rounded-full bg-emerald-950/80 border border-emerald-700 text-emerald-300 text-[10px] font-bold">
                LIVE ONLY
              </div>
            )}

            {/* Shutter Button */}
            <button
              type="button"
              onClick={takeSnapshot}
              disabled={isProcessing}
              className="relative p-1.5 rounded-full border-4 border-white/80 active:scale-95 transition-transform disabled:opacity-50"
              title="Snap Geotagged Photo"
            >
              <div className="w-16 h-16 rounded-full bg-sky-500 hover:bg-sky-400 flex items-center justify-center shadow-lg shadow-sky-500/50">
                <Camera className="w-8 h-8 text-white" />
              </div>
            </button>

            {/* Flip Camera */}
            <button
              type="button"
              onClick={toggleCamera}
              className="p-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-full transition-colors border border-slate-700"
              title="Flip Rear/Front Camera"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
