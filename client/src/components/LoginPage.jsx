import React, { useState, useEffect } from 'react';
import { Shield, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { GovPortalHeader, GovPortalFooter } from './auth/GovPortalChrome';
import { QuickDemoShortcuts } from './auth/DemoCredentialsPanel';
import EmailAuthForm from './auth/EmailAuthForm';
import { OAuthProviderButtons, OAuthModals } from './auth/OAuthModals';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

export default function LoginPage({ darkMode = false, setDarkMode }) {
  const { login, register, loginWithGoogle, loginWithDigiLocker, demoLogin } = useAuth();

  const [activeTab, setActiveTab] = useState('login');
  const [authProviders, setAuthProviders] = useState({
    demoMode: true,
    google: { mode: 'sandbox' },
    digilocker: { mode: 'sandbox' }
  });
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [oauthModal, setOauthModal] = useState(null);
  const [modalError, setModalError] = useState(null);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googlePassword, setGooglePassword] = useState('');
  const [digiId, setDigiId] = useState('');
  const [digiPin, setDigiPin] = useState('');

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

  const handleOpenDigiLocker = () => {
    setError(null);
    setModalError(null);
    if (authProviders.digilocker?.mode === 'live') {
      window.location.href = '/api/auth/digilocker';
      return;
    }
    setOauthModal('digilocker');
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

  const handleDigiLockerSubmit = async e => {
    e.preventDefault();
    setModalError(null);
    if (!digiId || digiId.trim().length < 4) {
      setModalError('Please enter a valid DigiLocker ID (e.g. DL-9820012345).');
      return;
    }
    if (!digiPin) {
      setModalError('Please enter your DigiLocker PIN / Password.');
      return;
    }
    setLoading(true);
    try {
      await loginWithDigiLocker({ digilockerId: digiId.trim(), pin: digiPin });
      setOauthModal(null);
    } catch (err) {
      setModalError(err.message || 'DigiLocker verification failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-[#F1F5F9] text-slate-900'} flex flex-col justify-between transition-colors`}>
      <GovPortalHeader darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="flex-1 flex flex-col justify-center py-8 px-4 sm:px-6">
        <div className="w-full max-w-md mx-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-6 sm:p-7 shadow-sm space-y-5 transition-colors">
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
                handleOpenDigiLocker={handleOpenDigiLocker}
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
                Municipal Security Portal • Email, Google &amp; DigiLocker Citizen Authentication
              </span>
            </div>
          </div>
        </div>
      </div>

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
        digiId={digiId}
        setDigiId={setDigiId}
        digiPin={digiPin}
        setDigiPin={setDigiPin}
        handleDigiLockerSubmit={handleDigiLockerSubmit}
        loading={loading}
      />
    </div>
  );
}
