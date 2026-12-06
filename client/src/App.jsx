import React, { useState, useEffect, Suspense, lazy } from 'react';
import Navbar from './components/Navbar';
import CitizenDashboard from './components/CitizenDashboard';
import LoginPage from './components/LoginPage';
import { GovPortalFooter } from './components/auth/GovPortalChrome';
import LocationGateModal from './components/LocationGateModal';

const AdminPortal = lazy(() => import('./components/AdminPortal'));
const FieldWorkerPortal = lazy(() => import('./components/FieldWorkerPortal'));
const InteractiveMap = lazy(() => import('./components/InteractiveMap'));
const ReportIssueModal = lazy(() => import('./components/ReportIssueModal'));
const ComplaintDetailsModal = lazy(() => import('./components/ComplaintDetailsModal'));
const GeotagCamera = lazy(() => import('./components/GeotagCamera'));
const PublicTrackView = lazy(() => import('./components/PublicTrackView'));
import { api } from './utils/api';
import { getOfflineQueue, flushOfflineQueue } from './utils/offlineQueue';
import { useAuth } from './context/AuthContext';
import { useLocationContext } from './context/LocationContext';
import {
  Home,
  Camera,
  MapPin,
  Shield,
  Smartphone,
  CheckCircle2,
  LogOut,
  FileText,
  Wrench
} from 'lucide-react';

export default function App() {
  const { user, loading: authLoading, logout } = useAuth();
  const { region, showRegionPicker } = useLocationContext();
  const isAdmin = user?.role === 'admin';
  const isWorker = user?.role === 'field_worker';

  // Dark Mode State
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('civicpulse_theme') === 'dark';
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('civicpulse_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('civicpulse_theme', 'light');
    }
  }, [darkMode]);

  const [complaints, setComplaints] = useState([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);
  const [activeView, setActiveView] = useState('citizen'); // 'citizen' | 'admin' | 'map'
  const [isMobileDeviceFrame, setIsMobileDeviceFrame] = useState(false);

  // Modals
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [pendingCapture, setPendingCapture] = useState(null);
  const [showStandaloneCamera, setShowStandaloneCamera] = useState(false);
  const [successToast, setSuccessToast] = useState(null);
  const [offlineCount, setOfflineCount] = useState(0);
  const [publicTrackId, setPublicTrackId] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('track') || null;
  });

  const refreshOfflineCount = async () => {
    const q = await getOfflineQueue();
    setOfflineCount(q.filter(i => i.status !== 'failed').length);
  };

  const handleSyncOffline = async () => {
    const res = await flushOfflineQueue();
    await refreshOfflineCount();
    if (res.synced > 0) {
      triggerToast(`Synced ${res.synced} offline item(s) to CivicPulse!`);
      fetchComplaints();
    }
  };

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    refreshOfflineCount();
    const onOnline = () => { handleSyncOffline(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Strict Role Route Enforcement: No Cross-Portal Access
  useEffect(() => {
    if (user?.role === 'admin') {
      if (activeView === 'citizen' || activeView === 'worker') setActiveView('admin');
    } else if (user?.role === 'field_worker') {
      if (activeView === 'citizen' || activeView === 'admin') setActiveView('worker');
    } else if (user?.role === 'citizen') {
      if (activeView === 'admin' || activeView === 'worker') setActiveView('citizen');
    }
  }, [user, activeView]);

  // Fetch complaints (role-isolated & regional shard-scoped by backend)
  const fetchComplaints = async () => {
    if (!user || !region?.shardId) return;
    setLoadingComplaints(true);
    try {
      const data = await api.getComplaints({ shardId: region.shardId, limit: 50 });
      setComplaints(data);
    } catch (err) {
      console.error('Error fetching complaints:', err);
    } finally {
      setLoadingComplaints(false);
    }
  };

  useEffect(() => {
    if (user && region?.shardId) {
      fetchComplaints();
    }
  }, [user, region?.shardId]);

  const triggerToast = msg => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const handleReportSuccess = newComplaint => {
    if (newComplaint?.offline) {
      refreshOfflineCount();
      triggerToast('Saved Offline — Auto-Sync Pending when back online.');
      return;
    }
    const officeMsg = newComplaint?.routedOffice
      ? ` Alert sent to ${newComplaint.routedOffice.name} (${newComplaint.routedOffice.distanceMeters ?? Math.round((newComplaint.routedOffice.distanceKm || 0) * 1000)}m ${newComplaint.routedOffice.bearingFromOffice || ''} away).`
      : '';
    triggerToast(`Grievance ${newComplaint.id} registered!${officeMsg}`);
    fetchComplaints();
  };

  if (publicTrackId) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-slate-100 flex items-center justify-center"><div className="w-7 h-7 border-3 border-sky-600 border-t-transparent rounded-full animate-spin" /></div>}>
        <PublicTrackView
          ticketId={publicTrackId}
          onBack={() => {
            setPublicTrackId(null);
            window.history.replaceState({}, document.title, window.location.pathname);
          }}
        />
      </Suspense>
    );
  }

  // 1. Splash while verifying auth
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-sky-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // 2. REQUIRE LOGIN FIRST: If no user is logged in, show LoginPage
  if (!user) {
    return <LoginPage darkMode={darkMode} setDarkMode={setDarkMode} />;
  }

  // Filter complaints for Map view:
  // Citizen sees only their reported issues; Field Worker sees assigned jobs; Admin sees ALL complaints across city!
  const mapComplaints = isAdmin
    ? complaints
    : isWorker
      ? complaints.filter(c => c.assignedWorkerId === user?.id)
      : complaints.filter(c => c.userId === user?.id);

  // 3. Render Dashboard View Content
  const renderContent = () => {
    if (activeView === 'worker' && isWorker) {
      return (
        <FieldWorkerPortal
          complaints={complaints}
          onRefresh={fetchComplaints}
          onSelectComplaint={setSelectedComplaint}
          onOfflineQueued={refreshOfflineCount}
        />
      );
    }

    // ADMIN PORTAL
    if (activeView === 'admin' && isAdmin) {
      return (
        <AdminPortal
          complaints={complaints}
          onRefresh={fetchComplaints}
          onSelectComplaint={setSelectedComplaint}
          darkMode={darkMode}
          isMobile={isMobileDeviceFrame}
        />
      );
    }

    // MAP VIEW (ROLE ISOLATED)
    if (activeView === 'map') {
      return (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-800 p-5 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {isAdmin
                  ? 'Citywide Civic Grievance GIS Map'
                  : isWorker
                    ? 'Assigned Field Jobs Map'
                    : 'My Reported Issues Map'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isAdmin
                  ? 'Live geolocation pins of all reported issues across all municipal wards and users'
                  : isWorker
                    ? 'Live geolocation pins of civic repair jobs assigned to your field unit'
                    : 'Live geolocation pins of issues reported by your citizen account'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Critical Crisis
              </span>
              <span className="flex items-center gap-1.5 font-semibold text-orange-600 dark:text-orange-400">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> High
              </span>
              <span className="flex items-center gap-1.5 font-semibold text-yellow-600 dark:text-yellow-400">
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> Medium
              </span>
              <span className="flex items-center gap-1.5 font-semibold text-sky-600 dark:text-sky-400">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Low
              </span>
              <span className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Resolved
              </span>
            </div>
          </div>
          <InteractiveMap
            complaints={mapComplaints}
            center={region ? [region.lat, region.lng] : [19.076, 72.8777]}
            zoom={isAdmin ? 11 : 13}
            height={isMobileDeviceFrame ? '480px' : '620px'}
            darkMode={darkMode}
          />
        </div>
      );
    }

    // CITIZEN DASHBOARD (CITIZENS ONLY)
    return (
      <CitizenDashboard
        complaints={complaints}
        loading={loadingComplaints}
        onOpenReportModal={() => setShowReportModal(true)}
        onSelectComplaint={setSelectedComplaint}
        isMobile={isMobileDeviceFrame}
      />
    );
  };

  return (
    <div className={`min-h-screen ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'} flex flex-col transition-colors`}>
      {/* Post-Login Location Permission & Regional Shard Gate */}
      {(!region || showRegionPicker) && (
        <LocationGateModal allowClose={Boolean(region)} />
      )}

      {/* Toast Notification */}
      {successToast && (
        <div className="fixed top-20 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 text-xs animate-in slide-in-from-top duration-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Global Navbar */}
      <Navbar
        activeView={activeView}
        setActiveView={setActiveView}
        isMobileDeviceFrame={isMobileDeviceFrame}
        setIsMobileDeviceFrame={setIsMobileDeviceFrame}
        onOpenReportModal={() => setShowReportModal(true)}
        onRefresh={fetchComplaints}
        loading={loadingComplaints}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        offlineCount={offlineCount}
        onSyncOffline={handleSyncOffline}
      />

      {/* Layout Container: Full Web or Mobile Device Frame */}
      {isMobileDeviceFrame ? (
        /* Mobile Device Frame Simulation */
        <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 bg-slate-900/95">
          <div className="mb-2 text-center text-xs text-slate-400 font-mono flex items-center gap-2">
            <Smartphone className="w-3.5 h-3.5 text-sky-400" />
            <span>
              {isAdmin
                ? 'CivicPulse Mobile Admin • Command Center'
                : isWorker
                  ? 'CivicPulse Mobile Field Engineer • Assigned Jobs'
                  : 'CivicPulse Mobile Citizen App • Geotagging Camera Ready'}
            </span>
          </div>

          {/* Smartphone Frame Outer Chassis */}
          <div className="relative w-full max-w-[390px] h-[780px] bg-slate-950 rounded-[48px] p-3 shadow-2xl border-4 border-slate-700 flex flex-col overflow-hidden">
            {/* Dynamic Island / Speaker Notch */}
            <div className="absolute top-4 inset-x-0 mx-auto w-28 h-6 bg-black rounded-full z-30 flex items-center justify-center pointer-events-none">
              <div className="w-3 h-3 rounded-full bg-slate-900 mr-3 border border-slate-800" />
              <div className="w-2 h-2 rounded-full bg-sky-950" />
            </div>

            {/* Inner Phone Screen */}
            <div className="w-full h-full bg-slate-50 dark:bg-slate-950 rounded-[38px] overflow-hidden flex flex-col relative transition-colors">
              {/* Phone Status Bar */}
              <div className="pt-3 px-6 pb-2 flex items-center justify-between text-[11px] font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 z-20 transition-colors">
                <span>9:41</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">5G GPS</span>
                  <span>100%</span>
                </div>
              </div>

              {/* Mobile Screen Header */}
              <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between z-10 transition-colors">
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-xl ${isAdmin ? 'bg-purple-600' : isWorker ? 'bg-emerald-600' : 'bg-sky-600'} text-white flex items-center justify-center font-bold text-xs`}>
                    CP
                  </div>
                  <span className="font-bold text-xs text-slate-900 dark:text-white">
                    {isAdmin ? 'Admin Console' : isWorker ? 'Field Engineer' : 'CivicPulse Citizen'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {!isAdmin && !isWorker && (
                    <button
                      onClick={() => setShowStandaloneCamera(true)}
                      className="p-1.5 bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 rounded-lg text-xs font-semibold flex items-center gap-1"
                      title="Direct Camera Launch"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span className="text-[10px]">Camera</span>
                    </button>
                  )}
                  <button
                    onClick={logout}
                    className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg text-xs"
                    title="Log Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mobile Scrollable Viewport */}
              <div className="flex-1 overflow-y-auto p-3 pb-20">
                <Suspense fallback={<div className="py-16 flex justify-center"><div className="w-7 h-7 border-3 border-sky-600 border-t-transparent rounded-full animate-spin" /></div>}>
                  {renderContent()}
                </Suspense>
              </div>

              {/* Mobile Bottom Navigation Bar (ROLE ISOLATED) */}
              <div className="absolute bottom-0 inset-x-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 py-2 px-6 flex items-center justify-around z-20 transition-colors">
                {/* CITIZEN MOBILE BOTTOM BAR */}
                {!isAdmin && !isWorker ? (
                  <>
                    <button
                      onClick={() => setActiveView('citizen')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'citizen' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'
                      }`}
                    >
                      <Home className="w-5 h-5" />
                      <span>My Issues</span>
                    </button>

                    {/* Central Geotag Camera Action Button */}
                    <button
                      onClick={() => setShowReportModal(true)}
                      className="-mt-5 w-12 h-12 rounded-full bg-gradient-to-tr from-sky-600 to-indigo-600 text-white shadow-lg shadow-sky-600/40 flex items-center justify-center transition-transform active:scale-95"
                      title="Snap Geotagged Report"
                    >
                      <Camera className="w-6 h-6" />
                    </button>

                    <button
                      onClick={() => setActiveView('map')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'map' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'
                      }`}
                    >
                      <MapPin className="w-5 h-5" />
                      <span>My Map</span>
                    </button>
                  </>
                ) : isWorker ? (
                  /* FIELD ENGINEER MOBILE BOTTOM BAR */
                  <>
                    <button
                      onClick={() => setActiveView('worker')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'worker' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      <Wrench className="w-5 h-5" />
                      <span>Assigned Jobs</span>
                    </button>

                    <button
                      onClick={() => setActiveView('map')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'map' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      <MapPin className="w-5 h-5" />
                      <span>Jobs Map</span>
                    </button>
                  </>
                ) : (
                  /* ADMIN MOBILE BOTTOM BAR */
                  <>
                    <button
                      onClick={() => setActiveView('admin')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'admin' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-400'
                      }`}
                    >
                      <Shield className="w-5 h-5" />
                      <span>Triage</span>
                    </button>

                    <button
                      onClick={() => setActiveView('map')}
                      className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                        activeView === 'map' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-400'
                      }`}
                    >
                      <MapPin className="w-5 h-5" />
                      <span>City Map</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Standard Full Web Application Portal */
        <main className="flex-1 w-full px-4 sm:px-6 lg:px-10 py-6">
          <Suspense fallback={<div className="py-16 flex justify-center"><div className="w-7 h-7 border-3 border-sky-600 border-t-transparent rounded-full animate-spin" /></div>}>
            {renderContent()}
          </Suspense>
        </main>
      )}

      {/* Unified Footer */}
      <GovPortalFooter />

      {/* Modals */}
      <Suspense fallback={null}>
        {showReportModal && !isAdmin && !isWorker && (
          <ReportIssueModal
            onClose={() => {
              setShowReportModal(false);
              setPendingCapture(null);
            }}
            onSuccess={handleReportSuccess}
            darkMode={darkMode}
            initialCapture={pendingCapture}
          />
        )}

        {selectedComplaint && (
          <ComplaintDetailsModal
            complaint={selectedComplaint}
            onClose={() => setSelectedComplaint(null)}
            onStatusUpdated={fetchComplaints}
            darkMode={darkMode}
            isMobile={isMobileDeviceFrame}
          />
        )}

        {/* Standalone Geotag Camera Launcher from Mobile View */}
        {showStandaloneCamera && !isAdmin && !isWorker && (
          <GeotagCamera
            onCapture={data => {
              setPendingCapture(data);
              setShowStandaloneCamera(false);
              setShowReportModal(true);
            }}
            onClose={() => setShowStandaloneCamera(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
