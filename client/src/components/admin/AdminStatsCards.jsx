import React from 'react';

export default function AdminStatsCards({ stats, isMobile }) {
  return (
    <div className={`grid ${isMobile ? 'grid-cols-2 gap-2.5' : 'grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4'}`}>
      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#003366] dark:border-t-sky-500 shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          Total Issues
        </p>
        <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">All citizens combined</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#E65100] shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#B45309] dark:text-amber-400">
          Pending Triage
        </p>
        <h3 className="text-2xl font-black text-[#92400E] dark:text-amber-300 mt-1">{stats.pending}</h3>
        <span className="text-[11px] text-amber-700/80 dark:text-amber-400/80">Requires inspection</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#0B5ED7] shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#0B5ED7] dark:text-sky-400">
          In Progress
        </p>
        <h3 className="text-2xl font-black text-[#003366] dark:text-sky-300 mt-1">{stats.inProgress}</h3>
        <span className="text-[11px] text-sky-700/80 dark:text-sky-400/80">Crew dispatched</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#137333] shadow-sm transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#137333] dark:text-emerald-400">
          Resolved
        </p>
        <h3 className="text-2xl font-black text-[#137333] dark:text-emerald-300 mt-1">{stats.resolved}</h3>
        <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">Verified completed</span>
      </div>

      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-indigo-700 shadow-sm col-span-2 lg:col-span-1 transition-colors">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
          Resolution Rate
        </p>
        <h3 className="text-2xl font-black text-indigo-800 dark:text-indigo-300 mt-1">{stats.rate}%</h3>
        <span className="text-[11px] text-indigo-700/80 dark:text-indigo-400/80">Municipal SLA</span>
      </div>
    </div>
  );
}
