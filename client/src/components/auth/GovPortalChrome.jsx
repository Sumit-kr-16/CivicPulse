import React from 'react';
import { ShieldCheck, Sun, Moon } from 'lucide-react';

export function GovPortalHeader({ darkMode = false, setDarkMode }) {
  return (
    <div>
      <div className="h-1 flex">
        <div className="flex-1 bg-[#FF9933]" />
        <div className="flex-1 bg-white dark:bg-slate-800" />
        <div className="flex-1 bg-[#138808]" />
      </div>
      <div className="bg-[#0F2D52] dark:bg-slate-900 text-white py-3 px-4 sm:px-8 border-b border-slate-800 transition-colors">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                CivicPulse — Municipal Public Grievance Portal
              </h1>
              <p className="text-[11px] text-blue-200 dark:text-slate-400">
                Citizen Issue Reporting, Geotagged Verification &amp; Department Redressal
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <span className="hidden sm:inline-block text-[11px] font-semibold px-2.5 py-1 rounded bg-white/10 border border-white/20 text-blue-100">
              Official Citizen &amp; Officer Access
            </span>
            {typeof setDarkMode === 'function' && (
              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors"
                title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-blue-100" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GovPortalFooter() {
  return (
    <footer className="bg-[#0F2D52] dark:bg-slate-900 text-blue-100 dark:text-slate-300 border-t border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px]">
        <div className="flex items-center gap-2 text-center sm:text-left">
          <ShieldCheck className="w-4 h-4 text-sky-300 flex-shrink-0 hidden sm:block" />
          <div>
            <span className="font-bold text-white">CivicPulse © 2026</span>
            <span className="text-blue-200/80 dark:text-slate-400">
              {' '}• Municipal Public Grievance &amp; Civic Issue Redressal Portal
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-medium text-blue-200 dark:text-slate-400">
          <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15">GPS Verified</span>
          <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15">H3 Ward Routing</span>
          <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15">GIGW / DPDP 2023</span>
        </div>
      </div>
    </footer>
  );
}
