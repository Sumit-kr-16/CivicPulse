import React from 'react';

export default function AdminStatsCards({ stats, isMobile }) {
  return (
    <div className={`grid ${isMobile ? 'grid-cols-2 gap-2.5' : 'grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4'}`}>
      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Total Issues
        </p>
        <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</h3>
        <span className="text-[11px] text-slate-400 dark:text-slate-500">All citizens combined</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          Pending Triage
        </p>
        <h3 className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">{stats.pending}</h3>
        <span className="text-[11px] text-amber-600/80 dark:text-amber-400/80">Requires inspection</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
          In Progress
        </p>
        <h3 className="text-2xl font-black text-sky-700 dark:text-sky-300 mt-1">{stats.inProgress}</h3>
        <span className="text-[11px] text-sky-600/80 dark:text-sky-400/80">Crew dispatched</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          Resolved
        </p>
        <h3 className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">{stats.resolved}</h3>
        <span className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80">Verified completed</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm col-span-2 lg:col-span-1 transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
          Resolution Rate
        </p>
        <h3 className="text-2xl font-black text-purple-700 dark:text-purple-300 mt-1">{stats.rate}%</h3>
        <span className="text-[11px] text-purple-600/80 dark:text-purple-400/80">Municipal SLA</span>
      </div>
    </div>
  );
}
