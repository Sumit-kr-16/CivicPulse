import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Clock,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Calendar,
  Camera,
  ChevronRight,
  ShieldCheck,
  Layers,
  FileText
} from 'lucide-react';
import { getStatusBadge, getSeverityBadge } from '../data/civicIssues';
import { useAuth } from '../context/AuthContext';

function getDeptIcon(category) {
  if (category?.includes('Road')) return '🛣️';
  if (category?.includes('Light') || category?.includes('Electric')) return '💡';
  if (category?.includes('Water') || category?.includes('Sewer')) return '🚰';
  if (category?.includes('Waste') || category?.includes('Sanitation')) return '🗑️';
  if (category?.includes('Traffic')) return '🚦';
  if (category?.includes('Health')) return '🏥';
  if (category?.includes('Park') || category?.includes('Tree')) return '🌳';
  if (category?.includes('Animal')) return '🐕';
  if (category?.includes('Encroach') || category?.includes('Building')) return '🏢';
  if (category?.includes('Transit') || category?.includes('Transport')) return '🚌';
  return '🏛️';
}

export default function CitizenDashboard({
  complaints = [],
  loading = false,
  onOpenReportModal,
  onSelectComplaint,
  isMobile = false
}) {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');

  // Strict citizen isolation: citizen only sees their own complaints
  const myComplaints = useMemo(() => {
    return complaints.filter(c => {
      const isMine = user?.role === 'citizen' ? c.userId === user.id : true;
      const matchStatus = statusFilter === 'All' || c.status.toLowerCase() === statusFilter.toLowerCase();
      const matchSearch =
        searchTerm === '' ||
        (c.issueTitle || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.id || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.address || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.category || '').toLowerCase().includes(searchTerm.toLowerCase());
      return isMine && matchStatus && matchSearch;
    });
  }, [complaints, user, statusFilter, searchTerm]);

  // Metrics for citizen's grievances
  const stats = useMemo(() => {
    const list = user?.role === 'citizen' ? complaints.filter(c => c.userId === user.id) : complaints;
    const total = list.length;
    const pending = list.filter(c => ['Pending', 'Reopened'].includes(c.status)).length;
    const inProgress = list.filter(c =>
      ['Assigned', 'In Progress', 'Escalated', 'Pending Verification'].includes(c.status)
    ).length;
    const resolved = list.filter(c => c.status === 'Resolved').length;
    const byStatus = list.reduce((acc, c) => {
      acc[c.status] = (acc[c.status] || 0) + 1;
      return acc;
    }, {});
    return { total, pending, inProgress, resolved, byStatus };
  }, [complaints, user]);

  return (
    <div className="space-y-6">
      {/* Citizen Welcome Banner (Official Government Portal Style) */}
      <div className={`bg-[#0F2D52] rounded-xl ${isMobile ? 'p-4' : 'p-6 sm:p-7'} text-white shadow-sm border border-[#1a4070] relative overflow-hidden`}>
        <div className={`relative z-10 flex ${isMobile ? 'flex-col gap-4' : 'flex-col sm:flex-row sm:items-center justify-between gap-6'}`}>
          <div className="space-y-1.5">
            <h1 className={`${isMobile ? 'text-xl' : 'text-2xl'} font-bold tracking-tight`}>
              Welcome, {user?.name || 'Citizen'}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/90 max-w-xl leading-relaxed">
              Report civic issues like potholes, streetlights, and drainage with live geotagged
              evidence. Monitor real-time status and view verified resolution updates.
            </p>
            <div className="flex items-center gap-3 pt-1 text-xs text-sky-200 font-mono">
              <span className="truncate">Address: <strong>{user?.address || 'City Resident'}</strong></span>
              <span>•</span>
              <span>Status: Active</span>
            </div>
          </div>

          <button
            onClick={onOpenReportModal}
            className="flex-shrink-0 px-6 py-3.5 bg-white hover:bg-sky-50 text-sky-800 hover:text-sky-900 font-bold text-sm rounded-2xl shadow-lg transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2.5"
          >
            <Camera className="w-5 h-5 text-sky-600" />
            Report Civic Issue
          </button>
        </div>
      </div>

      {/* Metric KPI Cards */}
      <div className={`grid ${isMobile ? 'grid-cols-2 gap-2.5' : 'grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4'}`}>
        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-between transition-colors">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              My Reported Issues
            </p>
            <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</h3>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">Filed by you</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center font-bold text-xl">
            📋
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-between transition-colors">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Pending Triage
            </p>
            <h3 className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">{stats.pending}</h3>
            <span className="text-[11px] text-amber-600/80 dark:text-amber-400/80">Awaiting inspection</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-between transition-colors">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              In Progress
            </p>
            <h3 className="text-2xl font-black text-sky-700 dark:text-sky-300 mt-1">{stats.inProgress}</h3>
            <span className="text-[11px] text-sky-600/80 dark:text-sky-400/80">Crew deployed</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex items-center justify-between transition-colors">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Resolved & Closed
            </p>
            <h3 className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">{stats.resolved}</h3>
            <span className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80">Verified by admin</span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className={`bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex ${isMobile ? 'flex-col gap-3' : 'flex-col sm:flex-row sm:items-center justify-between gap-3'} transition-colors`}>
        {/* Status Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar text-xs">
          {['All', 'Pending', 'Assigned', 'In Progress', 'Pending Verification', 'Escalated', 'Reopened', 'Resolved'].map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl font-semibold transition-all whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-slate-900 dark:bg-sky-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
              }`}
            >
              {st} {st !== 'All' && `(${stats.byStatus?.[st] || 0})`}
            </button>
          ))}
        </div>

        {/* Search Bar */}
        <div className={`relative ${isMobile ? 'w-full' : 'w-full sm:w-72'}`}>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search my grievances..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 focus:bg-white dark:focus:bg-slate-900"
          />
        </div>
      </div>

      {/* Complaints Cards Grid */}
      {loading ? (
        <div className="py-20 text-center">
          <div className="w-8 h-8 border-3 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Loading civic grievances...</p>
        </div>
      ) : myComplaints.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-12 text-center border border-slate-200/80 dark:border-slate-700 shadow-sm transition-colors">
          <div className="w-16 h-16 rounded-3xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
            📝
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">No Grievances Found</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-5 leading-relaxed">
            {searchTerm || statusFilter !== 'All'
              ? 'No issues match your active search or filter. Try clearing filters.'
              : 'You have not reported any civic issues yet. Tap below to report a pothole, street light or water problem.'}
          </p>
          <button
            onClick={onOpenReportModal}
            className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl shadow-md shadow-sky-600/30 transition-all inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Report New Issue
          </button>
        </div>
      ) : (
        <div className={`grid ${isMobile ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5'}`}>
          {myComplaints.map(item => {
            const statusBadge = getStatusBadge(item.status);
            const severityBadge = getSeverityBadge(item.severity);
            const deptIcon = getDeptIcon(item.category);

            return (
              <div
                key={item.id}
                onClick={() => onSelectComplaint(item)}
                className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/90 dark:border-slate-700 hover:border-sky-400 dark:hover:border-sky-500 hover:shadow-lg transition-all p-5 cursor-pointer flex flex-col justify-between group gap-4"
              >
                {/* Header: ID, Category & Priority */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl p-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl flex-shrink-0">
                        {deptIcon}
                      </span>
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200 block">
                          {item.id}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          {new Date(item.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${severityBadge.bg}`}
                    >
                      {item.severity}
                    </span>
                  </div>

                  {/* Title & Category */}
                  <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                      {item.issueTitle}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {item.description || item.department}
                    </p>
                  </div>
                </div>

                {/* Location & GPS Info */}
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-100 dark:border-slate-700 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">{item.address}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                    <span>GPS: {Number(item.latitude || 0).toFixed(4)}°, {Number(item.longitude || 0).toFixed(4)}°</span>
                    <span>Acc: ±{item.accuracy || 3.5}m</span>
                  </div>
                </div>

                {/* Footer Status & Details */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${statusBadge.bg}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
                      {item.status}
                    </span>
                    {item.status === 'Pending Verification' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-600 text-white animate-pulse">
                        Action Needed: Verify Resolution
                      </span>
                    )}
                    {item.supporterCount > 1 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                        👍 {item.supporterCount}
                      </span>
                    )}
                  </div>

                  <span className="text-xs font-semibold text-sky-600 dark:text-sky-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                    Track Status <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
