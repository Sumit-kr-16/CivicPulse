import React, { useState, useMemo, useEffect } from 'react';
import { ShieldAlert, MapPin, FileText, Users, Bell } from 'lucide-react';
import InteractiveMap from './InteractiveMap';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import AdminStatsCards from './admin/AdminStatsCards';
import AdminGrievancesTab from './admin/AdminGrievancesTab';
import AdminCitizensTab from './admin/AdminCitizensTab';
import AdminNotificationsTab from './admin/AdminNotificationsTab';
import AdminActionModals from './admin/AdminActionModals';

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
  const [showMap, setShowMap] = useState(false);
  const [adminTab, setAdminTab] = useState('grievances');
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminWorkers, setAdminWorkers] = useState([]);
  const [assigningComplaint, setAssigningComplaint] = useState(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [officeNotifications, setOfficeNotifications] = useState([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [loadingAdminData, setLoadingAdminData] = useState(false);

  const loadAdminDirectory = async () => {
    setLoadingAdminData(true);
    try {
      const [usersData, notifData, workersData] = await Promise.all([
        api.getAdminUsers(region?.shardId),
        api.getOfficeNotifications(region?.shardId),
        api.getAdminWorkers(region?.shardId).catch(() => [])
      ]);
      setAdminUsers(usersData);
      setOfficeNotifications(notifData.notifications || []);
      setUnreadNotificationsCount(notifData.unreadCount || 0);
      setAdminWorkers(workersData);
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
    const pending = complaints.filter(c => c.status === 'Pending').length;
    const inProgress = complaints.filter(c => c.status === 'In Progress').length;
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
      if (resolutionImage) {
        const uploadRes = await api.uploadImage(
          resolutionImage,
          `resolved-${resolvingComplaint.id}-${Date.now()}.jpg`
        );
        uploadUrl = uploadRes.url;
      }
      await api.resolveComplaint(resolvingComplaint.id, {
        resolvedImageUrl: uploadUrl,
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
    <div className="space-y-6">
      {/* Top Banner (Official Municipal Command Center) */}
      <div className="bg-[#0F2D52] rounded-xl p-6 sm:p-7 text-white shadow-sm border border-[#1a4070] relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs font-semibold">
              <ShieldAlert className="w-3.5 h-3.5" />
              Municipal Command &amp; Resolution Center
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              City Civic Grievance Triage
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
              Admin console to monitor all citizen complaints, dispatch maintenance crews, and verify
              site repairs to close tasks.
            </p>
            <div className="flex items-center gap-3 pt-1 text-xs text-slate-400 font-mono">
              <span>Admin ID: <strong>{user?.email}</strong></span>
              <span>•</span>
              <span>Scope: All City Wards &amp; Departments</span>
            </div>
          </div>

          <button
            onClick={() => setShowMap(!showMap)}
            className="flex-shrink-0 px-5 py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs rounded-2xl shadow transition-all flex items-center justify-center gap-2"
          >
            <MapPin className="w-4 h-4 text-sky-400" />
            {showMap ? 'Hide City GIS Map' : 'View Live GIS Map'}
          </button>
        </div>
      </div>

      <AdminStatsCards stats={stats} isMobile={isMobile} />

      {showMap && (
        <div className="bg-white dark:bg-slate-800 p-4 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-md space-y-3 transition-colors">
          <div className="flex items-center justify-between">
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
          <InteractiveMap complaints={filteredComplaints} zoom={12} height="380px" darkMode={darkMode} />
        </div>
      )}

      {/* Admin View Switcher (3 Cleanly Separated Sections; System & Auth Logs remain hidden) */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setAdminTab('grievances')}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
            adminTab === 'grievances'
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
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
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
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
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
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
      </div>

      {adminTab === 'notifications' ? (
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
  );
}
