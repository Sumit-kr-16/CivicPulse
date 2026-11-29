import React from 'react';
import { Bell } from 'lucide-react';
import { getSeverityBadge } from '../../data/civicIssues';
import { api } from '../../utils/api';

export default function AdminNotificationsTab({
  officeNotifications,
  unreadNotificationsCount,
  region,
  complaints,
  onSelectComplaint,
  onRefreshDirectory,
  onSwitchToGrievances
}) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">
            Area Office Dispatch Alerts — {region?.city || region?.label || 'Active Area'} ({officeNotifications.length})
          </h3>
        </div>
        {unreadNotificationsCount > 0 && (
          <button
            type="button"
            onClick={async () => {
              await api.markAllNotificationsRead(region?.shardId);
              onRefreshDirectory();
            }}
            className="px-3 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 text-xs font-semibold hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
          >
            Mark All Read ({unreadNotificationsCount})
          </button>
        )}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-700/70">
        {officeNotifications.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No office dispatch notifications for {region?.city || region?.label || 'this area'} yet. New grievances filed in this area will automatically notify the nearest municipal office here.
          </div>
        ) : (
          officeNotifications.map(n => (
            <div
              key={n.id}
              className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                n.isRead ? 'bg-white dark:bg-slate-800' : 'bg-purple-50/60 dark:bg-purple-900/15'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" title="Unread" />}
                  <span className="font-mono text-[11px] font-bold text-purple-700 dark:text-purple-300">
                    {n.complaintId}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getSeverityBadge(n.severity).bg}`}>
                    {n.severity}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{n.issueTitle}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Notified Office: <span className="font-semibold">{n.officeName}</span>
                  {n.officeEmail ? ` (${n.officeEmail})` : ''}
                  {n.distanceMeters > 0 ? ` • ${n.distanceMeters}m ${n.bearing} from office` : ''}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {n.ward || n.city || 'Area Ward'} • Channel:{' '}
                  {n.channel === 'in_app+email' ? 'In-App + Email Alert Sent' : 'In-App Office Alert'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    if (!n.isRead) {
                      await api.markNotificationRead(n.id);
                      onRefreshDirectory();
                    }
                    const match = complaints.find(c => c.id === n.complaintId);
                    if (match && onSelectComplaint) {
                      onSelectComplaint(match);
                    } else {
                      onSwitchToGrievances();
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-purple-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  View Grievance
                </button>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.markNotificationRead(n.id);
                      onRefreshDirectory();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
