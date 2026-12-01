import React from 'react';
import { X, AlertCircle } from 'lucide-react';

export function OAuthProviderButtons({ handleOpenGoogle, loading }) {
  return (
    <div className="space-y-2">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
        Sign In With Verified Account
      </span>
      <button
        type="button"
        onClick={handleOpenGoogle}
        disabled={loading}
        className="w-full py-2.5 px-3 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-xs border border-slate-300 dark:border-slate-600 transition-all flex items-center justify-center gap-2"
      >
        <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
          <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z" />
          <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z" />
          <path fill="#FBBC05" d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 12.3s.6 3.3 1.6 5.3l3.7-2.8z" />
          <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z" />
        </svg>
        <span>Continue with Google</span>
      </button>
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
        <span className="flex-shrink mx-2 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-semibold">
          or Sign In with Email
        </span>
        <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
      </div>
    </div>
  );
}

export function OAuthModals({
  oauthModal,
  setOauthModal,
  modalError,
  setModalError,
  googleEmail,
  setGoogleEmail,
  googlePassword,
  setGooglePassword,
  handleGoogleSubmit,
  loading
}) {
  return (
    <>
      {oauthModal === 'google' && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-sm p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-white border border-slate-200 dark:border-transparent flex items-center justify-center text-xs font-bold text-slate-900">G</span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Continue with Google</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Citizen Sign-In &amp; Auto Sign-Up</p>
                </div>
              </div>
              <button type="button" onClick={() => { setOauthModal(null); setModalError(null); }} className="text-slate-400 hover:text-slate-700 dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-2.5 bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 rounded-xl flex items-start gap-2 text-xs">
                <AlertCircle className="w-4 h-4 text-red-500 dark:text-red-400 flex-shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleGoogleSubmit} noValidate className="space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white block">Demo Google ID:</span>
                  <span className="font-mono text-[#0F2D52] dark:text-sky-300">aarav.mehta@gmail.com / Google@123</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGoogleEmail('aarav.mehta@gmail.com');
                    setGooglePassword('Google@123');
                    setModalError(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-sky-600/10 dark:bg-sky-600/20 hover:bg-sky-600/20 dark:hover:bg-sky-600/30 text-[#0F2D52] dark:text-sky-300 font-semibold border border-sky-500/30 flex-shrink-0"
                >
                  Fill Demo
                </button>
              </div>
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">Google Email *</label>
                <input
                  type="email"
                  required
                  value={googleEmail}
                  onChange={e => setGoogleEmail(e.target.value)}
                  placeholder="aarav.mehta@gmail.com"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">Google Password *</label>
                <input
                  type="password"
                  required
                  value={googlePassword}
                  onChange={e => setGooglePassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold rounded-xl transition-all"
              >
                {loading ? 'Verifying...' : 'Sign In with Google'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
