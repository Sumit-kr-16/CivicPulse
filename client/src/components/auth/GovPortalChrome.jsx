import React from 'react';
import { ShieldCheck, Sun, Moon, LogIn } from 'lucide-react';
import { LanguageSelector } from '../../context/LanguageContext';

export function GovPortalHeader({ darkMode = false, setDarkMode, onLoginClick }) {
  return (
    <header className="sticky top-0 z-40 shadow-sm">
      {/* Official Portal Masthead */}
      <div className="bg-[#003366] dark:bg-slate-900 text-white py-3 px-4 sm:px-6 lg:px-8 border-b border-[#002244] dark:border-slate-800 transition-colors">
        <div className="w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-bold tracking-tight">
                CivicPulse — Public Grievance Redressal System
              </h1>
              <p className="text-[11px] text-blue-200 dark:text-slate-400">
                Department of Municipal Administration • Geotagged Verification &amp; Ward Redressal
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <LanguageSelector variant="header" />
            {typeof onLoginClick === 'function' && (
              <button
                type="button"
                onClick={onLoginClick}
                className="px-4 py-2 rounded-lg bg-[#E65100] hover:bg-[#cf4900] text-white font-bold text-xs shadow-sm transition-colors flex items-center gap-1.5 border border-white/15"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
            )}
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
    </header>
  );
}

export function GovPortalFooter() {
  return (
    <footer className="bg-[#003366] dark:bg-slate-900 text-blue-100 dark:text-slate-300 border-t border-[#002244] dark:border-slate-800 transition-colors">
      <div className="w-full px-4 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-center sm:text-left">
          <ShieldCheck className="w-4 h-4 text-sky-300 flex-shrink-0 hidden sm:block" />
          <div>
            <span className="font-bold text-white">CivicPulse © 2026</span>
            <span className="text-blue-200/80 dark:text-slate-400">
              {' '}• Municipal Public Grievance &amp; Civic Issue Redressal Portal
            </span>
          </div>
        </div>
        <span className="text-[11px] text-blue-200/85 dark:text-slate-400 text-center">
          Developed by <strong className="text-white font-semibold">Sumit Kumar</strong>
        </span>
      </div>
    </footer>
  );
}
