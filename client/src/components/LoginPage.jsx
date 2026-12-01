import React, { useState, useEffect } from 'react';
import { Shield, ShieldCheck, CheckCircle2, AlertCircle, MapPin, Camera, Clock, Sun, Moon } from 'lucide-react';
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
    <div className={`min-h-screen ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-[#F8FAFC] text-slate-900'} flex flex-col lg:flex-row transition-colors`}>
      {/* Mobile Header */}
      <div className="lg:hidden">
        <GovPortalHeader darkMode={darkMode} setDarkMode={setDarkMode} />
      </div>

      {/* Desktop Left Brand & Trust Panel */}
      <aside className="hidden lg:flex lg:w-[44%] xl:w-[42%] bg-[#0F2D52] dark:bg-slate-900 text-white flex-col justify-between relative overflow-hidden border-r border-slate-800">
        <div>
          <div className="h-1.5 flex">
            <div className="flex-1 bg-[#FF9933]" />
            <div className="flex-1 bg-white" />
            <div className="flex-1 bg-[#138808]" />
          </div>

          <div className="p-10 xl:p-12 space-y-8">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">CivicPulse</h1>
                <p className="text-xs text-blue-200 dark:text-slate-400">
                  Municipal Public Grievance Portal
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-3xl font-extrabold tracking-tight leading-tight">
                Transparent Civic Redressal, Geo-Verified in Real Time
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                Report neighborhood issues with live GPS evidence, track ward-level resolution, and verify completed fixes within 48 hours.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div className="p-4 rounded-xl bg-white/10 border border-white/15 flex items-start gap-3">
                <MapPin className="w-5 h-5 text-sky-300 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-white">GPS &amp; H3 Nearest-Office Routing</h3>
                  <p className="text-xs text-slate-300 mt-0.5">Issues automatically route to the closest municipal ward office.</p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-white/10 border border-white/15 flex items-start gap-3">
                <Camera className="w-5 h-5 text-emerald-300 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-white">Live Geotagged Verification</h3>
                  <p className="text-xs text-slate-300 mt-0.5">Camera evidence with &le;50m field-worker geofenced proof.</p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-white/10 border border-white/15 flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-300 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-xs font-bold text-white">48h Citizen Verification &amp; SLA</h3>
                  <p className="text-xs text-slate-300 mt-0.5">Confirm fixes or reopen tickets with automatic L1/L2 escalation.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-10 xl:px-12 pb-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            94.2% SLA Resolution Rate • GIGW / CPGRAMS Standard
          </div>
        </div>
      </aside>

      {/* Right Auth Panel */}
      <div className="flex-1 flex flex-col justify-between">
        <div className="hidden lg:flex items-center justify-end gap-3 px-8 pt-6">
          <span className="text-[11px] font-semibold px-3 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
            Official Citizen &amp; Officer Access
          </span>
          {typeof setDarkMode === 'function' && (
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          )}
        </div>

        <div className="flex-1 flex flex-col justify-center py-8 px-4 sm:px-8">
          <div className="w-full max-w-md mx-auto">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 sm:p-7 shadow-lg shadow-slate-200/50 dark:shadow-none space-y-5 transition-colors">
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

      <div className="lg:hidden">
          <GovPortalFooter />
        </div>
        <div className="hidden lg:block pb-5 text-center text-[11px] text-slate-500 dark:text-slate-400">
          CivicPulse Public Grievance &amp; Redressal Portal • Designed for Municipal Governance &amp; Citizen Services
        </div>
      </div>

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
