import React from 'react';
import { User, Shield, Wrench } from 'lucide-react';

export function QuickDemoShortcuts({ handleDemo, loading }) {
  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2 transition-colors">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
        Quick Demo Access
      </span>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => handleDemo('citizen')}
          disabled={loading}
          className="p-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-left transition-colors flex items-center gap-1.5"
        >
          <div className="w-6 h-6 rounded-md bg-[#0F2D52] dark:bg-sky-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            <User className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold block text-slate-900 dark:text-white truncate">Citizen</span>
            <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">Rajesh</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleDemo('field_worker')}
          disabled={loading}
          className="p-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-left transition-colors flex items-center gap-1.5"
        >
          <div className="w-6 h-6 rounded-md bg-emerald-700 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            <Wrench className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold block text-slate-900 dark:text-white truncate">Worker</span>
            <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">Rohan</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleDemo('admin')}
          disabled={loading}
          className="p-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-left transition-colors flex items-center gap-1.5"
        >
          <div className="w-6 h-6 rounded-md bg-slate-700 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            <Shield className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold block text-slate-900 dark:text-white truncate">Admin</span>
            <span className="text-[9px] text-slate-500 dark:text-slate-400 block truncate">Officer</span>
          </div>
        </button>
      </div>
    </div>
  );
}

export function ApprovedDemoCredentialsBox() {
  return (
    <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 space-y-1 transition-colors">
      <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2D52] dark:text-sky-400 block">
        Approved Demo Credentials
      </span>
      <p><strong className="text-slate-900 dark:text-white">Email:</strong> citizen@example.com / Citizen@123</p>
      <p><strong className="text-slate-900 dark:text-white">Google:</strong> aarav.mehta@gmail.com / Google@123</p>
      <p><strong className="text-slate-900 dark:text-white">DigiLocker:</strong> DL-9820012345 / Digi@123</p>
      <p><strong className="text-slate-900 dark:text-white">Field Worker:</strong> worker.west@civicpulse.gov / Worker@123</p>
    </div>
  );
}
