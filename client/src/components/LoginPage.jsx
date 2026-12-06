import React, { useState, useEffect } from 'react';
import {
  Shield,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Camera,
  Clock,
  Search,
  ArrowRight,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import { GovPortalHeader, GovPortalFooter } from './auth/GovPortalChrome';
import { QuickDemoShortcuts } from './auth/DemoCredentialsPanel';
import EmailAuthForm from './auth/EmailAuthForm';
import { OAuthProviderButtons, OAuthModals } from './auth/OAuthModals';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

const CIVIC_SLIDES = [
  {
    src: '/slides/road-pothole.jpg',
    category: 'Roads & Infrastructure',
    title: 'Road Potholes & Surface Damage',
    caption: 'Report hazardous potholes with live GPS coordinates for rapid municipal road repair.'
  },
  {
    src: '/slides/waterlogging-drain.jpg',
    category: 'Water & Drainage',
    title: 'Waterlogging & Clogged Storm Drains',
    caption: 'Flag blocked drains and monsoon flooding for immediate ward-level desilting.'
  },
  {
    src: '/slides/streetlight-outage.jpg',
    category: 'Public Lighting',
    title: 'Streetlight & Pole Outages',
    caption: 'Report unlit streets and faulty municipal lamps to keep neighborhoods safe at night.'
  },
  {
    src: '/slides/waste-overflow.jpg',
    category: 'Sanitation & Waste',
    title: 'Overflowing Bins & Waste Collection',
    caption: 'Notify sanitation teams with geotagged evidence for priority garbage clearance.'
  }
];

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
  const [slideIdx, setSlideIdx] = useState(0);
  const [slidePaused, setSlidePaused] = useState(false);

  useEffect(() => {
    if (slidePaused) return;
    const timer = setInterval(() => {
      setSlideIdx(prev => (prev + 1) % CIVIC_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [slidePaused]);

  const scrollToAuth = () => {
    const el = document.getElementById('auth-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
      if (authProviders.demoMode === true) {
        setEmail('admin@civicpulse.gov');
        setPassword('Admin@123');
      }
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
      {/* Unified Top Header with Right-Corner Login Button */}
      <GovPortalHeader darkMode={darkMode} setDarkMode={setDarkMode} onLoginClick={scrollToAuth} />

      <main id="main-content" className="flex-1 space-y-10 pb-12">
        {/* 1. Horizontal Civic Issues Slideshow (Full-Viewport Hero) */}
        <section className="w-full px-2 sm:px-4 lg:px-6 pt-3">
          <div
            className="relative rounded-2xl overflow-hidden border border-[#D1D9E6] dark:border-slate-700 bg-slate-900 shadow-lg"
            onMouseEnter={() => setSlidePaused(true)}
            onMouseLeave={() => setSlidePaused(false)}
          >
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${slideIdx * 100}%)` }}
            >
              {CIVIC_SLIDES.map((slide, i) => (
                <div key={i} className="w-full flex-shrink-0 relative h-[68vh] sm:h-[76vh] lg:h-[calc(100vh-96px)]">
                  <img
                    src={slide.src}
                    alt={slide.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#001a33]/90 via-[#001a33]/35 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 lg:p-12 text-white space-y-2">
                    <span className="inline-block text-xs font-bold uppercase tracking-wider px-3 py-1 rounded bg-[#E65100] text-white">
                      {slide.category}
                    </span>
                    <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
                      {slide.title}
                    </h2>
                    <p className="text-sm sm:text-base text-blue-100/95 max-w-3xl">
                      {slide.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSlideIdx((slideIdx - 1 + CIVIC_SLIDES.length) % CIVIC_SLIDES.length)}
              aria-label="Previous slide"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSlideIdx((slideIdx + 1) % CIVIC_SLIDES.length)}
              aria-label="Next slide"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <div className="absolute bottom-4 right-5 flex items-center gap-1.5">
              {CIVIC_SLIDES.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSlideIdx(i)}
                  aria-label={`Go to slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    i === slideIdx ? 'w-6 bg-[#E65100]' : 'w-2 bg-white/50 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* 2. Check Your Issue by Unique ID */}
        <section className="w-full px-2 sm:px-4 lg:px-6">
          <form
            onSubmit={handleQuickTrack}
            className="bg-[#003366] dark:bg-slate-900 border border-[#002244] dark:border-slate-700 rounded-2xl p-8 sm:p-12 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6"
          >
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                Public Grievance Tracker • No Login Required
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold">
                Check Your Issue Status by Unique Ticket ID
              </h2>
              <p className="text-sm sm:text-base text-blue-100/85">
                Enter your CivicPulse Ticket ID (e.g. CP-2026-1001) to view real-time status and officer updates.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto md:min-w-[500px]">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-blue-200/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={trackTicketInput}
                  onChange={e => setTrackTicketInput(e.target.value)}
                  placeholder="Enter Unique ID (e.g. CP-2026-1001)"
                  className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-white/10 border border-white/25 text-sm text-white placeholder-blue-200/60 focus:outline-none focus:border-sky-400"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-3.5 rounded-xl bg-[#E65100] hover:bg-[#cf4900] text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 flex-shrink-0"
              >
                <span>Track Issue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </section>

        {/* 3. About Our Website + Civic Photography */}
        <section className="w-full px-2 sm:px-4 lg:px-6 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#003366] dark:border-t-sky-500 rounded-2xl p-6 sm:p-10 lg:p-12 shadow-sm space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E65100]">
                  About CivicPulse
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Centralized Municipal Public Grievance Redressal &amp; Ward Monitoring
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  CivicPulse connects citizens directly with municipal ward offices. Report neighborhood infrastructure issues using geotagged photos and multilingual voice or text descriptions, track live repair progress, and verify completed work within 48 hours.
                </p>
              </div>
              <div className="lg:col-span-5">
                <div className="relative rounded-xl overflow-hidden border border-[#D1D9E6] dark:border-slate-700 shadow-sm h-56 sm:h-72 lg:h-80">
                  <img
                    src="/slides/municipal-engineers.jpg"
                    alt="Municipal engineers inspecting repaired urban road infrastructure"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#001a33]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-3.5 text-white">
                    <p className="text-xs font-bold">On-Site Municipal Verification</p>
                    <p className="text-[11px] text-blue-100/90">Field engineers inspect and close ward repairs with geofenced proof.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-[#F5F7FA] dark:bg-slate-800/70 border border-[#D1D9E6] dark:border-slate-700 flex items-start gap-3">
                <span className="w-7 h-7 rounded bg-[#E65100] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  01
                </span>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-[#003366] dark:text-sky-400" />
                    Lodge with Live GPS &amp; Voice
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Capture site evidence and describe the issue by typing or speaking in major Indian languages.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] dark:bg-slate-800/70 border border-[#D1D9E6] dark:border-slate-700 flex items-start gap-3">
                <span className="w-7 h-7 rounded bg-[#003366] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  02
                </span>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#003366] dark:text-sky-400" />
                    Auto-Route to Ward Office
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    H3 spatial routing assigns your ticket to the nearest municipal office and field engineer.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F5F7FA] dark:bg-slate-800/70 border border-[#D1D9E6] dark:border-slate-700 flex items-start gap-3">
                <span className="w-7 h-7 rounded bg-[#137333] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                  03
                </span>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#137333] dark:text-emerald-400" />
                    48h Citizen Verification
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Review geofenced proof of repair and confirm resolution or reopen the grievance.
                  </p>
                </div>
              </div>
            </div>

            {/* Visual Civic Categories Grid */}
            <div className="space-y-3 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Supported Municipal Departments &amp; Issue Categories
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {CIVIC_SLIDES.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl overflow-hidden border border-[#D1D9E6] dark:border-slate-700 bg-[#F5F7FA] dark:bg-slate-800/70 group"
                  >
                    <div className="h-36 sm:h-44 overflow-hidden">
                      <img
                        src={item.src}
                        alt={item.category}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#E65100] block">
                        {item.category}
                      </span>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                        {item.title}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Login / Registration Section (Balanced 2-Column Visual + Auth Card) */}
        <section id="auth-section" className="w-full px-2 sm:px-4 lg:px-6 scroll-mt-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch min-h-[72vh]">
            {/* Left Visual Showcase Card */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-[#D1D9E6] dark:border-slate-700 rounded-2xl overflow-hidden shadow-sm flex flex-col justify-between">
              <div className="relative h-72 sm:h-96 lg:h-[420px]">
                <img
                  src="/slides/citizen-reporting.jpg"
                  alt="Citizen capturing geotagged civic issue photo on smartphone"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#001a33]/85 via-[#001a33]/20 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 text-white space-y-1">
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#137333] text-white">
                    Empowering Citizens
                  </span>
                  <h3 className="text-lg font-extrabold">
                    Snap, Speak &amp; Submit in Under 60 Seconds
                  </h3>
                </div>
              </div>

              <div className="p-6 space-y-4 flex-1 flex flex-col justify-center">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Sign in as a citizen to lodge geotagged complaints, or sign in as a municipal officer to triage ward-level queues and dispatch field engineers.
                </p>
                <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#137333] dark:text-emerald-400 flex-shrink-0" />
                    <span>Live GPS camera verification prevents duplicate or fake reports</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#137333] dark:text-emerald-400 flex-shrink-0" />
                    <span>Voice input with NLP across 13 major Indian languages</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#137333] dark:text-emerald-400 flex-shrink-0" />
                    <span>Automated SLA escalation and 48-hour citizen confirmation</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Auth Card */}
            <div className="lg:col-span-6 flex items-center justify-center">
              <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-[#D1D9E6] dark:border-slate-700 border-t-4 border-t-[#003366] dark:border-t-sky-500 rounded-2xl p-6 sm:p-10 shadow-sm space-y-5 transition-colors">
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

            {authProviders.demoMode === true && (
              <QuickDemoShortcuts handleDemo={handleDemo} loading={loading} />
            )}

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
      </section>
    </main>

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
