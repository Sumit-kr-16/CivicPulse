import React from 'react';
import { Users, ShieldCheck } from 'lucide-react';

export default function AdminCitizensTab({ adminUsers, region, loadingAdminData }) {
  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Registered Citizens — {region?.city || region?.label || 'Active Area'} ({adminUsers.length})
            </h3>
          </div>
          <span className="text-xs text-slate-400">Area-scoped records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 uppercase font-semibold">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Auth Provider</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Phone &amp; Ward</th>
                <th className="px-5 py-3">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {adminUsers.map(u => (
                <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-700/30">
                  <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">{u.name}</td>
                  <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                      {u.authProvider === 'digilocker' && <ShieldCheck className="w-3 h-3 text-indigo-500" />}
                      {u.authProvider || 'local'}
                      {u.digilockerVerified ? ' (KYC)' : ''}
                    </span>
                  </td>
                  <td className="px-5 py-3 capitalize font-medium text-slate-700 dark:text-slate-300">{u.role}</td>
                  <td className="px-5 py-3 text-slate-500 dark:text-slate-400">
                    {u.phone || '—'} • {u.ward}
                  </td>
                  <td className="px-5 py-3 text-slate-400">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
              {!loadingAdminData && adminUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-400">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
