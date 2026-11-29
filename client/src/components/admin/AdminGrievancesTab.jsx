import React from 'react';
import { Search, CheckCircle2, Eye } from 'lucide-react';
import { CITY_WARDS, CIVIC_CATEGORIES, getStatusBadge, getSeverityBadge } from '../../data/civicIssues';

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

export default function AdminGrievancesTab({
  filteredComplaints,
  selectedWard,
  setSelectedWard,
  selectedStatus,
  setSelectedStatus,
  selectedCategory,
  setSelectedCategory,
  searchTerm,
  setSearchTerm,
  onSelectComplaint,
  onOpenStatusModal,
  onOpenAssignModal,
  onOpenResolveModal
}) {
  return (
    <>
      {/* Multi-Parameter Filter Controls */}
      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs transition-colors">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          <select
            value={selectedWard}
            onChange={e => setSelectedWard(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
          >
            {CITY_WARDS.map(w => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Assigned">Assigned</option>
            <option value="In Progress">In Progress</option>
            <option value="Pending Verification">Pending Verification</option>
            <option value="Escalated">Escalated</option>
            <option value="Reopened">Reopened</option>
            <option value="Resolved">Resolved</option>
          </select>

          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
          >
            {CIVIC_CATEGORIES.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search all grievances across city..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 focus:bg-white dark:focus:bg-slate-900"
          />
        </div>
      </div>

      {/* Complaints Data Table */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden transition-colors">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">
            All Reported Grievances ({filteredComplaints.length})
          </h3>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Monitoring grievances across all users
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3">Tracking ID</th>
                <th className="px-4 py-3">Issue Title &amp; Dept</th>
                <th className="px-4 py-3">Location &amp; Ward</th>
                <th className="px-4 py-3">Citizen Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700 text-slate-700 dark:text-slate-300">
              {filteredComplaints.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No complaints match current filters
                  </td>
                </tr>
              ) : (
                filteredComplaints.map(item => {
                  const statusBadge = getStatusBadge(item.status);
                  const severityBadge = getSeverityBadge(item.severity);
                  const isResolved = item.status === 'Resolved';
                  const deptIcon = getDeptIcon(item.category);

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-750 transition-colors cursor-pointer group"
                      onClick={() => onSelectComplaint(item)}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl p-1.5 bg-slate-100 dark:bg-slate-700 rounded-lg flex-shrink-0">
                            {deptIcon}
                          </span>
                          <div>
                            <span className="font-mono font-bold text-slate-900 dark:text-white block">
                              {item.id}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">
                              {new Date(item.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 max-w-xs">
                        <p className="font-bold text-slate-900 dark:text-white truncate">{item.issueTitle}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.department}
                        </p>
                        <span className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.2 rounded-full border ${severityBadge.bg}`}>
                          {item.severity} Priority
                        </span>
                        {item.escalationLevel > 0 && (
                          <span className="inline-block mt-1 ml-1.5 text-[10px] font-bold px-2 py-0.2 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 border border-orange-300 dark:border-orange-700">
                            SLA L{item.escalationLevel}
                          </span>
                        )}
                        {item.supporterCount > 1 && (
                          <span className="inline-block mt-1 ml-1.5 text-[10px] font-bold px-2 py-0.2 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">
                            👍 {item.supporterCount} Citizens
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 max-w-xs">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{item.address}</p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">{item.ward}</p>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{item.userName}</p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{item.userPhone || item.userEmail}</p>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${statusBadge.bg}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                          {item.status}
                        </span>
                        {item.assignedWorkerName && (
                          <p className="text-[10px] text-indigo-600 dark:text-indigo-300 font-medium mt-1 truncate max-w-[140px]">
                            👷 {item.assignedWorkerName}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right space-x-1.5" onClick={e => e.stopPropagation()}>
                        {!isResolved && (
                          <>
                            <button
                              onClick={() => onOpenAssignModal && onOpenAssignModal(item)}
                              className="px-2.5 py-1.5 bg-indigo-50 dark:bg-indigo-900/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 font-semibold rounded-lg text-xs transition-colors"
                            >
                              {item.assignedWorkerId ? 'Reassign' : 'Assign'}
                            </button>
                            <button
                              onClick={() => onOpenStatusModal(item)}
                              className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-semibold rounded-lg text-xs transition-colors"
                            >
                              Status
                            </button>
                            <button
                              onClick={() => onOpenResolveModal(item)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs shadow-sm transition-colors inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => onSelectComplaint(item)}
                          className="px-2.5 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 text-white font-semibold rounded-lg text-xs transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
