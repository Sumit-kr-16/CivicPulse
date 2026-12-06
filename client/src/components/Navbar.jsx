import React from 'react';
import {
  ShieldCheck,
  Smartphone,
  Monitor,
  Camera,
  LogOut,
  Shield,
  MapPin,
  RefreshCw,
  Sun,
  Moon,
  FileText,
  Bell,
  WifiOff,
  Wrench
} from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { LanguageSelector } from '../context/LanguageContext';

export default function Navbar({
  activeView,
  setActiveView,
  isMobileDeviceFrame,
  setIsMobileDeviceFrame,
  onOpenReportModal,
  onRefresh,
  loading,
  darkMode,
  setDarkMode,
  offlineCount = 0,
  onSyncOffline
}) {
  const { user, logout } = useAuth();
  const { region, setShowRegionPicker } = useLocationContext();
  const isAdmin = user?.role === 'admin' || user?.rbacRole === 'ADMIN';
  const isWorker = user?.role === 'field_worker' || user?.rbacRole === 'FIELD_WORKER';
  const roleLabel = isAdmin ? 'Admin' : isWorker ? 'Field Engineer' : 'Citizen';
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [myNotifs, setMyNotifs] = React.useState([]);
  const [unreadCount, setUnreadCount] = React.useState(0);

  const loadNotifs = React.useCallback(() => {
    if (!user) return;
    api.getMyNotifications()
      .then(d => {
        setMyNotifs(d.notifications || []);
        setUnreadCount(d.unreadCount || 0);
      })
      .catch(() => {});
  }, [user]);

  React.useEffect(() => {
    loadNotifs();
    const t = setInterval(loadNotifs, 20000);
    return () => clearInterval(t);
  }, [loadNotifs]);

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 transition-colors w-full max-w-full overflow-x-clip">
      <div className="w-full px-3 sm:px-4 lg:px-6 min-h-14 py-1.5 flex flex-wrap items-center justify-between gap-2">
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-600/25 flex-shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="font-extrabold text-sm sm:text-lg tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Civic<span className="text-sky-600 dark:text-sky-400">Pulse</span>
            </span>
            <span
              className={`text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md font-mono uppercase flex-shrink-0 whitespace-nowrap ${
                isAdmin
                  ? 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                  : isWorker
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
              }`}
            >
              {roleLabel}
            </span>
          </div>
        </div>

        {/* View Switcher Tabs (Desktop / Tablet >= 640px and not in 390px simulator) */}
        {!isMobileDeviceFrame && (
          <nav className="hidden md:flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold flex-shrink-0">
            {/* CITIZEN ONLY TABS */}
            {!isAdmin && !isWorker && (
              <>
                <button
                  onClick={() => setActiveView('citizen')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'citizen'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>My Grievances</span>
                </button>
                <button
                  onClick={() => setActiveView('map')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'map'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-600" />
                  <span>My Issues Map</span>
                </button>
              </>
            )}

            {/* FIELD WORKER ONLY TABS */}
            {isWorker && (
              <>
                <button
                  onClick={() => setActiveView('worker')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'worker'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-white'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Assigned Jobs</span>
                </button>
                <button
                  onClick={() => setActiveView('map')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'map'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Jobs Map</span>
                </button>
              </>
            )}

            {/* ADMIN ONLY TABS */}
            {isAdmin && (
              <>
                <button
                  onClick={() => setActiveView('admin')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'admin'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-white'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Command Center</span>
                </button>
                <button
                  onClick={() => setActiveView('map')}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === 'map'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-purple-500" />
                  <span>Citywide Map</span>
                </button>
              </>
            )}
          </nav>
        )}

        {/* Action Controls & User Account */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-end min-w-0">
          {offlineCount > 0 && (
            <button
              type="button"
              onClick={onSyncOffline}
              className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap"
              title="Click to sync offline items now"
            >
              <WifiOff className="w-3 h-3" />
              <span>Pending ({offlineCount})</span>
            </button>
          )}

          {/* In-App Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(!notifOpen);
                if (!notifOpen) loadNotifs();
              }}
              className="relative p-1.5 sm:p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-50 overflow-hidden text-xs">
                <div className="px-3.5 py-2.5 border-b dark:border-slate-700 flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Notifications ({unreadCount} unread)</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.markAllMyNotificationsRead();
                        loadNotifs();
                      }}
                      className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                  {myNotifs.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">No notifications yet.</div>
                  ) : (
                    myNotifs.slice(0, 10).map(n => (
                      <div
                        key={n.id}
                        onClick={async () => {
                          if (!n.isRead) {
                            await api.markMyNotificationRead(n.id);
                            loadNotifs();
                          }
                        }}
                        className={`p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/40 ${
                          n.isRead ? 'opacity-70' : 'bg-sky-50/50 dark:bg-sky-950/20'
                        }`}
                      >
                        <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Active Region / Shard Switcher */}
          {region && (
            <button
              type="button"
              onClick={() => setShowRegionPicker(true)}
              className="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title={`Active Regional Shard: ${region.shardId} (Click to change location)`}
            >
              <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 flex-shrink-0" />
              <span className="max-w-[95px] truncate">{region.city || region.label}</span>
              <span className="hidden 2xl:inline text-[10px] font-mono text-sky-600 dark:text-sky-400">
                · {region.shardId.replace('shard_', '')}
              </span>
            </button>
          )}

          {/* Refresh Button */}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="p-1.5 sm:p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-sky-600' : ''}`} />
          </button>

          {/* Web / Mobile Simulator Mode Toggle */}
          <button
            onClick={() => setIsMobileDeviceFrame(!isMobileDeviceFrame)}
            className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
              isMobileDeviceFrame
                ? 'bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="Toggle between Mobile App Frame and Web Portal"
          >
            {isMobileDeviceFrame ? (
              <>
                <Monitor className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span className="hidden xl:inline">Web Portal</span>
              </>
            ) : (
              <>
                <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span className="hidden xl:inline">Mobile View</span>
              </>
            )}
          </button>

          {/* Report Issue CTA (CITIZEN ONLY) */}
          {!isAdmin && !isWorker && (
            <button
              onClick={onOpenReportModal}
              className="px-2 sm:px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl shadow-md shadow-sky-600/25 transition-all flex items-center gap-1 active:scale-95"
              title="Report Civic Issue"
            >
              <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Report</span>
            </button>
          )}

          {/* User Profile Pill & Sign Out */}
          {user && (
            <div className="flex items-center gap-1 sm:gap-2 border-l border-slate-200 dark:border-slate-800 pl-1.5 sm:pl-2">
              <div className="text-right hidden 2xl:block max-w-[120px] truncate">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block truncate leading-tight">
                  {user.name}
                </span>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate font-mono">
                  {roleLabel}
                </span>
              </div>

              <div
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                  isAdmin
                    ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800'
                    : isWorker
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                      : 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-800'
                }`}
                title={`${user.name} (${user.role})`}
              >
                {isAdmin ? 'A' : isWorker ? 'W' : user.name?.[0] || 'C'}
              </div>

              <button
                onClick={logout}
                className="p-1.5 sm:px-2 sm:py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950 hover:text-red-600 text-slate-600 dark:text-slate-400 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                title="Log Out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}

          {/* Website Language Switcher */}
          <LanguageSelector variant="navbar" />

          {/* Dark / Light Mode Toggle (Rightmost Corner) */}
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-1.5 sm:p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex-shrink-0"
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>
        </div>
      </div>

      {/* Responsive Secondary Navigation Bar for Small Screens (< 768px) */}
      {!isMobileDeviceFrame && (
        <div className="md:hidden px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-around text-xs font-semibold transition-colors">
          {isAdmin ? (
            <>
              <button
                onClick={() => setActiveView('admin')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'admin'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Command Center</span>
              </button>
              <button
                onClick={() => setActiveView('map')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'map'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-purple-500" />
                <span>Citywide Map</span>
              </button>
            </>
          ) : isWorker ? (
            <>
              <button
                onClick={() => setActiveView('worker')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'worker'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Assigned Jobs</span>
              </button>
              <button
                onClick={() => setActiveView('map')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'map'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                <span>Jobs Map</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setActiveView('citizen')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'citizen'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>My Grievances</span>
              </button>
              <button
                onClick={() => setActiveView('map')}
                className={`py-1 px-3 rounded-lg flex items-center gap-1.5 ${
                  activeView === 'map'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>My Issues Map</span>
              </button>
            </>
          )}
        </div>
      )}
    </header>
  );
}
