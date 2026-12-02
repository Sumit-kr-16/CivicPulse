import React, { useState, useEffect } from 'react';
import { Shield, ShieldCheck, CheckCircle2, AlertCircle, MapPin, Camera, Clock, Search, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { GovPortalHeader, GovPortalFooter } from './auth/GovPortalChrome';
import { QuickDemoShortcuts } from './auth/DemoCredentialsPanel';
import EmailAuthForm from './auth/EmailAuthForm';
import { OAuthProviderButtons, OAuthModals } from './auth/OAuthModals';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

export default function LoginPage({ darkMode = false, setDarkMode }) {
  const { login, register, loginWithGoogle, demoLogin } = useAuth();

  const [activeTab, setActiveTab] = useState('login');
  const [authProviders, setAuthProviders] = useState({
    demoMode: true,
    google: { mode: 'sandbox' }
  });
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [oauthModal, setOauthModal] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googlePassword, setGooglePassword] = useState('');

  useEffect(() => {
    api.getAuthProviders().then(setAuthProviders).catch(() => {});
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      setError(authErr);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const [regOtp, setRegOtp] = useState('');
  const [regOtpSent, setRegOtpSent] = useState(false);

  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [trackTicketInput, setTrackTicketInput] = useState('');

  const handleQuickTrack = e => {
    e.preventDefault();
    const cleaned = trackTicketInput.trim().toUpperCase();
    if (!cleaned) return;
    window.location.href = `/?track=${encodeURIComponent(cleaned)}`;
  };

  const switchTab = tab => {
    setActiveTab(tab);
    setError(null);
    setSuccessMessage(null);
    setFieldErrors({});
    setRegOtpSent(false);
    setRegOtp('');
    setResetOtpSent(false);
    setResetOtp('');
    setNewPassword('');
    setConfirmPassword('');
    if (tab === 'admin') {
      setEmail('admin@civicpulse.gov');
      setPassword('Admin@123');
    } else if (email === 'admin@civicpulse.gov') {
      setEmail('');
      setPassword('');
    }
  };

  const handlePhoneChange = e => {
    const raw = e.target.value.replace(/\D/g, '');
    if (raw.length <= 10) {
      setPhone(raw);
      if (raw.length === 10 && PHONE_REGEX.test(raw)) {
        setFieldErrors(prev => ({ ...prev, phone: null }));
      }
    }
  };

  const handleSendRegistrationOtp = async () => {
    setError(null);
    setSuccessMessage(null);
    const errors = {};
    if (!name || name.trim().length < 2) errors.name = 'Full name must be at least 2 characters';
    if (!phone || phone.length !== 10 || !PHONE_REGEX.test(phone)) errors.phone = 'Phone must be a 10-digit mobile number starting with 6, 7, 8, or 9';
    if (!address || address.trim().length < 3) errors.address = 'Please enter your locality / residential address';
    if (!email || !EMAIL_REGEX.test(email.trim())) errors.email = 'Please enter a valid email address';
    if (!password || password.length < 6) errors.password = 'Password must be at least 6 characters long';

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setOtpLoading(true);
    try {
      await api.sendOtp(email.trim(), 'register');
      setRegOtpSent(true);
      setSuccessMessage(`A 6-digit verification code has been dispatched to ${email.trim()}. Please enter it below to complete registration.`);
    } catch (err) {
      setError(err.message || 'Failed to send verification code');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleSendResetOtp = async () => {
    setError(null);
    setSuccessMessage(null);
    if (!email || !EMAIL_REGEX.test(email.trim())) {
      setFieldErrors(prev => ({ ...prev, email: 'Please enter your registered email address' }));
      return;
    }
    setOtpLoading(true);
    try {
      await api.sendOtp(email.trim(), 'reset');
      setResetOtpSent(true);
      setSuccessMessage(`A 6-digit password reset code has been dispatched to ${email.trim()}. Please check your email.`);
      setFieldErrors(prev => ({ ...prev, email: null }));
    } catch (err) {
      setError(err.message || 'Failed to send password reset code');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleRegisterSubmit = async e => {
    e.preventDefault();
    setError(null);
    if (!regOtp || regOtp.trim().length !== 6) {
      setFieldErrors(prev => ({ ...prev, regOtp: 'Please enter the 6-digit code received in your email' }));
      return;
    }
    if (!dpdpConsent) {
      setError('Please accept the DPDP Act 2023 data processing consent to continue.');
      return;
    }
    setLoading(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        phone,
        address: address.trim(),
        otp: regOtp.trim(),
        dpdpConsent
      });
    } catch (err) {
      setError(err.message || 'Registration failed. Please check the code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async e => {
    e.preventDefault();
    setError(null);
    const errors = {};
    if (!resetOtp || resetOtp.trim().length !== 6) errors.resetOtp = 'Please enter the 6-digit code sent to your email';
    if (!newPassword || newPassword.length < 6) errors.newPassword = 'New password must be at least 6 characters long';
    if (newPassword !== confirmPassword) errors.confirmPassword = 'Passwords do not match';

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      const res = await api.resetPassword({
        email: email.trim(),
        otp: resetOtp.trim(),
        newPassword
      });
      setSuccessMessage(res.message || 'Password reset successfully! You can now sign in with your new password.');
      setPassword('');
      setResetOtpSent(false);
      setResetOtp('');
      setTimeout(() => setActiveTab('login'), 2000);
    } catch (err) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async e => {
    e.preventDefault();
    setError(null);
    if (!email || !EMAIL_REGEX.test(email.trim())) {
      setFieldErrors(prev => ({ ...prev, email: 'Please enter a valid email address' }));
      return;
    }
    if (!password) {
      setFieldErrors(prev => ({ ...prev, password: 'Password is required' }));
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err.message || 'Invalid credentials. Please verify your email and password.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async role => {
    setError(null);
    setLoading(true);
    try {
      await demoLogin(role);
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenGoogle = () => {
    setError(null);
    setModalError(null);
    if (authProviders.google?.mode === 'live') {
      window.location.href = '/api/auth/google';
      return;
    }
    setOauthModal('google');
  };

  const handleGoogleSubmit = async e => {
    e.preventDefault();
    setModalError(null);
    if (!googleEmail || !EMAIL_REGEX.test(googleEmail.trim())) {
      setModalError('Invalid email format. Please enter a complete email (e.g. aarav.mehta@gmail.com).');
      return;
    }
    if (!googlePassword) {
      setModalError('Please enter your Google demo password.');
      return;
    }
    setLoading(true);
    try {
      await loginWithGoogle({ email: googleEmail.trim(), password: googlePassword });
      setOauthModal(null);
    } catch (err) {
      setModalError(err.message || 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-[#F5F7FA] text-slate-900'} flex flex-col transition-colors`}>
      {/* Unified Top Header */}
      <GovPortalHeader darkMode={darkMode} setDarkMode={setDarkMode} />

      <div id="main-content" className="flex-1 flex flex-col lg:flex-row">
        {/* Desktop Left CPGRAMS-Inspired Citizen Information & Redressal Panel */}
        <aside className="hidden lg:flex lg:w-[44%] xl:w-[42%] bg-[#003366] dark:bg-slate-900 text-white flex-col justify-between relative overflow-hidden border-r border-[#002244] dark:border-slate-800">
          <div className="p-10 xl:p-12 space-y-7">
            <div className="space-y-3">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#E65100] text-white">
                Citizen Redressal Gateway
              </span>
              <h2 className="text-3xl font-extrabold tracking-tight leading-tight">
                Centralized Civic Grievance &amp; Ward Monitoring
              </h2>
              <p className="text-sm text-blue-100/90 leading-relaxed max-w-md">
                Lodge municipal complaints with live GPS evidence, track department action in real time, and verify completed repairs.
              </p>
            </div>

            <div className="space-y-3 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                3-Step Grievance Redressal Process
              </p>
              <div className="p-3.5 rounded-lg bg-white/10 border border-white/15 flex items-start gap-3">
                <span className="w-6 h-6 rounded bg-[#E65100] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  01
                </span>
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-sky-300" />
                    Lodge Grievance with Geotagged Photo
                  </h3>
                  <p className="text-xs text-blue-100/80 mt-0.5">Capture live site evidence with automatic GPS verification.</p>
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-white/10 border border-white/15 flex items-start gap-3">
                <span className="w-6 h-6 rounded bg-sky-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  02
                </span>
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-sky-300" />
                    Auto-Route to Nearest Ward Office
                  </h3>
                  <p className="text-xs text-blue-100/80 mt-0.5">H3 spatial routing dispatches the closest municipal crew.</p>
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-white/10 border border-white/15 flex items-start gap-3">
                <span className="w-6 h-6 rounded bg-[#137333] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  03
                </span>
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-300" />
                    48h Citizen Verification &amp; SLA Closure
                  </h3>
                  <p className="text-xs text-blue-100/80 mt-0.5">Confirm the repair or reopen the ticket if unresolved.</p>
                </div>
              </div>
            </div>

            {/* CPGRAMS-Style Public Ticket Tracker */}
            <form
              onSubmit={handleQuickTrack}
              className="p-4 rounded-lg bg-[#002244] dark:bg-slate-800/80 border border-white/15 space-y-2.5"
            >
              <label className="text-[11px] font-bold uppercase tracking-wider text-blue-200 block">
                View Grievance Status (No Login Required)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-blue-200/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={trackTicketInput}
                    onChange={e => setTrackTicketInput(e.target.value)}
                    placeholder="Enter Ticket ID (e.g. CP-2026-1001)"
                    className="w-full pl-8 pr-3 py-2 rounded-md bg-white/10 border border-white/20 text-xs text-white placeholder-blue-200/60 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-md bg-[#E65100] hover:bg-[#cf4900] text-white text-xs font-bold transition-colors flex items-center gap-1 flex-shrink-0"
                >
                  Track <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </aside>

        {/* Right Auth Panel */}
        <div className="flex-1 flex flex-col justify-center py-8 px-4 sm:px-8">
          <div className="w-full max-w-md mx-auto">
            <div className="bg-white dark:bg-slate-900 border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#003366] dark:border-t-sky-500 rounded-xl p-6 sm:p-7 shadow-sm space-y-5 transition-colors">
            <div className={`grid ${authProviders.demoMode === false ? 'grid-cols-3' : 'grid-cols-2'} p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700`}>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`py-2 rounded-md transition-all truncate px-2 ${
                  activeTab === 'login' || activeTab === 'forgot'
                    ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Citizen Sign In
              </button>
              {authProviders.demoMode === false && (
                <button
                  type="button"
                  onClick={() => switchTab('register')}
                  className={`py-2 rounded-md transition-all truncate px-2 ${
                    activeTab === 'register'
                      ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                      : 'hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Register
                </button>
              )}
              <button
                type="button"
                onClick={() => switchTab('admin')}
                className={`py-2 rounded-md transition-all truncate px-2 flex items-center justify-center gap-1.5 ${
                  activeTab === 'admin'
                    ? 'bg-[#0F2D52] dark:bg-sky-600 text-white shadow-sm'
                    : 'hover:text-slate-900 dark:hover:text-white text-slate-700 dark:text-slate-300'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Municipal Officer
              </button>
            </div>

            <QuickDemoShortcuts handleDemo={handleDemo} loading={loading} />

            {(activeTab === 'login' || activeTab === 'register') && (
              <OAuthProviderButtons
                handleOpenGoogle={handleOpenGoogle}
                loading={loading}
              />
            )}

            {error && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 rounded-xl flex items-start gap-2 text-xs">
                <AlertCircle className="w-4 h-4 text-red-500 dark:text-red-400 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div className="p-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-xl flex items-start gap-2 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <EmailAuthForm
              activeTab={activeTab}
              switchTab={switchTab}
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              name={name}
              setName={setName}
              phone={phone}
              handlePhoneChange={handlePhoneChange}
              address={address}
              setAddress={setAddress}
              regOtp={regOtp}
              setRegOtp={setRegOtp}
              regOtpSent={regOtpSent}
              resetOtp={resetOtp}
              setResetOtp={setResetOtp}
              newPassword={newPassword}
              setNewPassword={setNewPassword}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              resetOtpSent={resetOtpSent}
              loading={loading}
              otpLoading={otpLoading}
              fieldErrors={fieldErrors}
              setFieldErrors={setFieldErrors}
              handleLoginSubmit={handleLoginSubmit}
              handleSendRegistrationOtp={handleSendRegistrationOtp}
              handleRegisterSubmit={handleRegisterSubmit}
              handleSendResetOtp={handleSendResetOtp}
              handleResetSubmit={handleResetSubmit}
              dpdpConsent={dpdpConsent}
              setDpdpConsent={setDpdpConsent}
            />

            <div className="pt-3 text-center text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700">
              <span>
                Municipal Security Portal • Email &amp; Google Citizen Authentication
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Unified Footer */}
      <GovPortalFooter />

      <OAuthModals
        oauthModal={oauthModal}
        setOauthModal={setOauthModal}
        modalError={modalError}
        setModalError={setModalError}
        googleEmail={googleEmail}
        setGoogleEmail={setGoogleEmail}
        googlePassword={googlePassword}
        setGooglePassword={setGooglePassword}
        handleGoogleSubmit={handleGoogleSubmit}
        loading={loading}
      />
    </div>
  );
}
