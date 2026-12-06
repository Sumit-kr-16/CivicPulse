import React, { useState, useMemo, useEffect } from 'react';
import { ShieldAlert, MapPin, FileText, Users, Bell, Search, Layers, Download, BarChart3, Link2 } from 'lucide-react';
import InteractiveMap from './InteractiveMap';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import AdminStatsCards from './admin/AdminStatsCards';
import AdminGrievancesTab from './admin/AdminGrievancesTab';
import AdminCitizensTab from './admin/AdminCitizensTab';
import AdminNotificationsTab from './admin/AdminNotificationsTab';
import AdminActionModals from './admin/AdminActionModals';
import AdminLedgerTab from './admin/AdminLedgerTab';

export default function AdminPortal({
  complaints = [],
  onRefresh,
  onSelectComplaint,
  darkMode = false,
  isMobile = false
}) {
  const { user } = useAuth();
  const { region } = useLocationContext();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedWard, setSelectedWard] = useState('All Wards');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showMap, setShowMap] = useState(!isMobile);
  const [adminTab, setAdminTab] = useState('grievances');
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminWorkers, setAdminWorkers] = useState([]);
  const [assigningComplaint, setAssigningComplaint] = useState(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [officeNotifications, setOfficeNotifications] = useState([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const loadAdminDirectory = async () => {
    setLoadingAdminData(true);
    try {
      const [usersData, notifData, workersData, analyticsData] = await Promise.all([
        api.getAdminUsers(region?.shardId),
        api.getOfficeNotifications(region?.shardId),
        api.getAdminWorkers(region?.shardId).catch(() => []),
        api.getAdminAnalytics(region?.shardId).catch(() => null)
      ]);
      setAdminUsers(usersData);
      setOfficeNotifications(notifData.notifications || []);
      setUnreadNotificationsCount(notifData.unreadCount || 0);
      setAdminWorkers(workersData);
      if (analyticsData) setAnalytics(analyticsData);
    } catch (err) {
      console.error('Error loading admin directory:', err);
    } finally {
      setLoadingAdminData(false);
    }
  };

  useEffect(() => {
    loadAdminDirectory();
    const timer = setInterval(() => {
      api.getOfficeNotifications(region?.shardId)
        .then(data => {
          setOfficeNotifications(data.notifications || []);
          setUnreadNotificationsCount(data.unreadCount || 0);
        })
        .catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [complaints.length, region?.shardId]);

  const [resolvingComplaint, setResolvingComplaint] = useState(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolutionImage, setResolutionImage] = useState(null);
  const [showResolutionCamera, setShowResolutionCamera] = useState(false);
  const [resolutionGps, setResolutionGps] = useState({ lat: 19.07609, lng: 72.87742 });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [adminActionError, setAdminActionError] = useState(null);

  const [updatingComplaint, setUpdatingComplaint] = useState(null);
  const [newStatus, setNewStatus] = useState('In Progress');
  const [actionTitle, setActionTitle] = useState('');
  const [actionComment, setActionComment] = useState('');

  const filteredComplaints = useMemo(() => {
    return complaints.filter(c => {
      const matchWard = selectedWard === 'All Wards' || c.ward === selectedWard;
      const matchStatus = selectedStatus === 'All' || c.status.toLowerCase() === selectedStatus.toLowerCase();
      const matchCategory = selectedCategory === 'All' || c.category === selectedCategory;
      const q = searchTerm.toLowerCase();
      const matchSearch =
        searchTerm === '' ||
        c.id.toLowerCase().includes(q) ||
        c.issueTitle.toLowerCase().includes(q) ||
        c.userName.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q);
      return matchWard && matchStatus && matchCategory && matchSearch;
    });
  }, [complaints, selectedWard, selectedStatus, selectedCategory, searchTerm]);

  const stats = useMemo(() => {
    const total = complaints.length;
    const pending = complaints.filter(c => ['Pending', 'Reopened'].includes(c.status)).length;
    const inProgress = complaints.filter(c =>
      ['Assigned', 'In Progress', 'Escalated', 'Pending Verification'].includes(c.status)
    ).length;
    const resolved = complaints.filter(c => c.status === 'Resolved').length;
    const rate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    return { total, pending, inProgress, resolved, rate };
  }, [complaints]);

  const handleStatusSubmit = async e => {
    e.preventDefault();
    if (!updatingComplaint) return;
    setIsSubmitting(true);
    setAdminActionError(null);
    try {
      await api.updateComplaintStatus(updatingComplaint.id, {
        status: newStatus,
        actionTitle: actionTitle || `Status updated to ${newStatus}`,
        comment: actionComment || `Municipal review performed by ${user?.name || 'Administrator'}`,
        adminNotes: actionComment
      });
      setUpdatingComplaint(null);
      if (onRefresh) onRefresh();
    } catch (err) {
      setAdminActionError(err.message || 'Failed to update status');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResolutionSubmit = async e => {
    e.preventDefault();
    if (!resolvingComplaint) return;
    setIsSubmitting(true);
    setAdminActionError(null);
    try {
      let uploadUrl = null;
      let resolutionMediaHash = null;
      if (resolutionImage) {
        const uploadRes = await api.uploadImage(
          resolutionImage,
          `resolved-${resolvingComplaint.id}-${Date.now()}.jpg`
        );
        uploadUrl = uploadRes.url;
        resolutionMediaHash = uploadRes.mediaHash || null;
      }
      await api.resolveComplaint(resolvingComplaint.id, {
        resolvedImageUrl: uploadUrl,
        resolutionMediaHash,
        notes: resolutionNotes || 'Site repair finalized, inspected, and verified.',
        latitude: resolutionGps.lat,
        longitude: resolutionGps.lng
      });
      setResolvingComplaint(null);
      setResolutionImage(null);
      setResolutionNotes('');
      if (onRefresh) onRefresh();
    } catch (err) {
      setAdminActionError(err.message || 'Failed to resolve grievance');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={isMobile ? 'space-y-6' : 'lg:flex lg:gap-6 items-start'}>
      {/* Desktop Left Command Sidebar */}
      {!isMobile && (
        <aside className="hidden lg:flex lg:w-64 flex-shrink-0 bg-[#003366] dark:bg-slate-900 text-white rounded-xl p-4 flex-col justify-between border border-[#002244] dark:border-slate-800 shadow-sm sticky top-20 min-h-[620px]">
          <div className="space-y-6">
            <div className="px-2 pt-1 space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/30 text-[10px] font-bold uppercase tracking-wider">
                <ShieldAlert className="w-3 h-3" />
                Command Center
              </div>
              <h2 className="text-base font-extrabold tracking-tight text-white pt-1">
                Municipal Admin
              </h2>
              <p className="text-[11px] text-blue-200/80 dark:text-slate-400">
                Citywide Grievance Triage
              </p>
            </div>

            <nav className="space-y-1.5">
              <button
                type="button"
                onClick={() => setAdminTab('grievances')}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between ${
                  adminTab === 'grievances'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4" />
                  Grievances Queue
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
                  {filteredComplaints.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAdminTab('users');
                  loadAdminDirectory();
                }}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between ${
                  adminTab === 'users'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4" />
                  Citizens Directory
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
                  {adminUsers.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAdminTab('notifications');
                  loadAdminDirectory();
                }}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between ${
                  adminTab === 'notifications'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Bell className="w-4 h-4" />
                  Office Alerts
                </span>
                {unreadNotificationsCount > 0 ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold">
                    {unreadNotificationsCount}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
                    {officeNotifications.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAdminTab('ledger')}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between ${
                  adminTab === 'ledger'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Link2 className="w-4 h-4" />
                  Integrity Ledger
                </span>
                <span className="text-[10px] font-bold uppercase text-emerald-300">SHA-256</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMap(!showMap)}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-between ${
                  showMap
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4" />
                  Live GIS Heatmap
                </span>
                <span className="text-[10px] font-bold uppercase">
                  {showMap ? 'ON' : 'OFF'}
                </span>
              </button>
            </nav>
          </div>

          <div className="p-3.5 rounded-xl bg-white/10 border border-white/15 space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
              <Layers className="w-3 h-3" />
              Active Geo-Shard
            </div>
            <p className="text-xs font-semibold text-white truncate">
              {region?.name || 'All Regions (5 Shards)'}
            </p>
            <p className="text-[11px] text-slate-300 truncate font-mono">
              {user?.email}
            </p>
          </div>
        </aside>
      )}

      {/* Main Dashboard Workspace */}
      <div className="flex-1 min-w-0 space-y-5">
        {/* Top Command Bar */}
        <div className={`bg-white dark:bg-slate-900 rounded-xl border border-[#D1D9E6] dark:border-slate-700 shadow-sm flex flex-col justify-between gap-4 transition-colors ${isMobile ? 'p-4' : 'p-4 sm:p-5 md:flex-row md:items-center'}`}>
          <div className="min-w-0">
            <h1 className={`${isMobile ? 'text-xl' : 'text-xl sm:text-2xl'} font-extrabold tracking-tight text-slate-900 dark:text-white`}>
              City Civic Grievance Triage
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live H3 Ward Routing • 48h Citizen Verification Loop • {adminWorkers.length} Field Engineers
            </p>
          </div>

          <div className={`flex flex-wrap items-center gap-2.5 ${isMobile ? 'w-full' : ''}`}>
            <div className={`relative min-w-0 ${isMobile ? 'w-full' : 'flex-1 sm:flex-initial'}`}>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search Ticket ID or Ward..."
                className={`w-full ${isMobile ? '' : 'sm:w-56'} pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0F2D52] dark:focus:border-sky-500`}
              />
            </div>

            <button
              type="button"
              onClick={async () => {
                setExportingCsv(true);
                try {
                  const blob = await api.exportAdminCsv(region?.shardId);
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `civicpulse-audit-${region?.shardId || 'all'}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                } catch (err) {
                  alert(err.message || 'CSV export failed');
                } finally {
                  setExportingCsv(false);
                }
              }}
              disabled={exportingCsv}
              className={`${isMobile ? 'w-full justify-center' : ''} px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-lg shadow-sm transition-all flex items-center gap-1.5`}
            >
              <Download className="w-3.5 h-3.5" />
              {exportingCsv ? 'Exporting...' : 'Export CSV'}
            </button>

            <button
              type="button"
              onClick={() => setShowMap(!showMap)}
              className={`${isMobile ? 'w-full justify-center' : ''} px-4 py-2 bg-[#003366] hover:bg-[#002244] dark:bg-sky-600 dark:hover:bg-sky-500 text-white font-bold text-xs rounded-lg shadow-sm transition-all flex items-center gap-2`}
            >
              <MapPin className="w-3.5 h-3.5" />
              {showMap ? 'Hide GIS Map' : 'View GIS Map'}
            </button>
          </div>
        </div>

        <AdminStatsCards stats={stats} isMobile={isMobile} />

        {analytics && (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-[#D1D9E6] dark:border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
              <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Executive SLA Summary
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
              <span>
                SLA Escalations: <strong className="text-amber-700 dark:text-amber-400">{analytics.slaBreached} ({analytics.slaBreachRatePct}%)</strong>
              </span>
              <span>
                Avg Resolution:{' '}
                <strong className="text-sky-700 dark:text-sky-300">
                  {analytics.avgResolutionHours != null ? `${analytics.avgResolutionHours}h` : 'N/A'}
                </strong>
              </span>
              {analytics.repeatHotspots?.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 font-semibold">
                  H3 Repeat Hotspots: <strong>{analytics.repeatHotspots.length}</strong>
                </span>
              )}
              {analytics.workerScorecard?.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
                  Active Crews: <strong>{analytics.workerScorecard.length}</strong>
                </span>
              )}
              {analytics.byCategory?.slice(0, 3).map(cat => (
                <span key={cat.name} className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 font-medium">
                  {cat.name}: <strong>{cat.total}</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {showMap && (
          <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-3 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Citywide GIS Heatmap &amp; Grievance Pins ({filteredComplaints.length})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Critical Crisis
                </span>
                <span className="flex items-center gap-1 font-medium text-orange-600 dark:text-orange-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> High
                </span>
                <span className="flex items-center gap-1 font-medium text-yellow-600 dark:text-yellow-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> Medium
                </span>
                <span className="flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Low
                </span>
                <span className="flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Resolved
                </span>
              </div>
            </div>
            <InteractiveMap complaints={filteredComplaints} zoom={12} height="340px" darkMode={darkMode} />
          </div>
        )}

        {/* Mobile / Tablet View Switcher */}
        <div className={`${isMobile ? 'flex' : 'flex lg:hidden'} flex-wrap items-center gap-2.5`}>
          <button
            type="button"
            onClick={() => setAdminTab('grievances')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              adminTab === 'grievances'
                ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <FileText className="w-4 h-4" />
            Grievances Queue ({filteredComplaints.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('users');
              loadAdminDirectory();
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              adminTab === 'users'
                ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Users className="w-4 h-4" />
            Registered Citizens ({adminUsers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('notifications');
              loadAdminDirectory();
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              adminTab === 'notifications'
                ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Bell className="w-4 h-4" />
            Area Office Alerts ({officeNotifications.length})
            {unreadNotificationsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold leading-none">
                {unreadNotificationsCount} new
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('ledger')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              adminTab === 'ledger'
                ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Link2 className="w-4 h-4" />
            Integrity Ledger
          </button>
        </div>

        {adminTab === 'ledger' ? (
        <AdminLedgerTab isMobile={isMobile} />
      ) : adminTab === 'notifications' ? (
        <AdminNotificationsTab
          officeNotifications={officeNotifications}
          unreadNotificationsCount={unreadNotificationsCount}
          region={region}
          complaints={complaints}
          onSelectComplaint={onSelectComplaint}
          onRefreshDirectory={loadAdminDirectory}
          onSwitchToGrievances={() => setAdminTab('grievances')}
        />
      ) : adminTab === 'users' ? (
        <AdminCitizensTab adminUsers={adminUsers} region={region} loadingAdminData={loadingAdminData} />
      ) : (
        <AdminGrievancesTab
          filteredComplaints={filteredComplaints}
          selectedWard={selectedWard}
          setSelectedWard={setSelectedWard}
          selectedStatus={selectedStatus}
          setSelectedStatus={setSelectedStatus}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          onSelectComplaint={onSelectComplaint}
          onOpenStatusModal={item => {
            setUpdatingComplaint(item);
            setNewStatus(item.status === 'Pending' ? 'In Progress' : item.status);
            setActionTitle('');
            setActionComment('');
          }}
          onOpenAssignModal={item => {
            setAssigningComplaint(item);
            setSelectedWorkerId(item.assignedWorkerId || adminWorkers[0]?.id || '');
            setAdminActionError(null);
          }}
          onOpenResolveModal={item => {
            setResolvingComplaint(item);
            setResolutionImage(null);
            setResolutionNotes('');
            setResolutionGps({ lat: item.latitude, lng: item.longitude });
          }}
        />
      )}

      <AdminActionModals
        updatingComplaint={updatingComplaint}
        setUpdatingComplaint={setUpdatingComplaint}
        newStatus={newStatus}
        setNewStatus={setNewStatus}
        actionTitle={actionTitle}
        setActionTitle={setActionTitle}
        actionComment={actionComment}
        setActionComment={setActionComment}
        handleStatusSubmit={handleStatusSubmit}
        resolvingComplaint={resolvingComplaint}
        setResolvingComplaint={setResolvingComplaint}
        resolutionNotes={resolutionNotes}
        setResolutionNotes={setResolutionNotes}
        resolutionImage={resolutionImage}
        setResolutionImage={setResolutionImage}
        showResolutionCamera={showResolutionCamera}
        setShowResolutionCamera={setShowResolutionCamera}
        resolutionGps={resolutionGps}
        setResolutionGps={setResolutionGps}
        handleResolutionSubmit={handleResolutionSubmit}
        isSubmitting={isSubmitting}
        adminActionError={adminActionError}
      />

      {assigningComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b dark:border-slate-700 pb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Assign Field Engineer</h3>
                <span className="text-slate-400 font-mono">{assigningComplaint.id} • {assigningComplaint.issueTitle}</span>
              </div>
              <button onClick={() => setAssigningComplaint(null)} className="text-slate-400 hover:text-slate-600 text-sm">✕</button>
            </div>
            {adminActionError && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl">{adminActionError}</div>
            )}
            <div className="space-y-2">
              <label className="block font-semibold text-slate-600 dark:text-slate-300">Select Area Field Worker</label>
              <select
                value={selectedWorkerId}
                onChange={e => setSelectedWorkerId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              >
                {adminWorkers.length === 0 && <option value="">No field workers in this shard</option>}
                {adminWorkers.map(w => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.email}) — {w.resolvedCount || 0} completed
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssigningComplaint(null)} className="px-3 py-2 text-slate-500 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={isSubmitting || !selectedWorkerId}
                onClick={async () => {
                  setIsSubmitting(true);
                  setAdminActionError(null);
                  try {
                    await api.assignWorker(assigningComplaint.id, selectedWorkerId);
                    setAssigningComplaint(null);
                    if (onRefresh) onRefresh();
                  } catch (err) {
                    setAdminActionError(err.message || 'Failed to assign worker');
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl"
              >
                {isSubmitting ? 'Assigning...' : 'Confirm Assignment'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
