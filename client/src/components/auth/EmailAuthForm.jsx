import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User,
  Phone,
  MapPin,
  ArrowRight,
  Shield,
  KeyRound,
  RefreshCw,
  Send,
  CheckCircle2,
  ChevronLeft
} from 'lucide-react';
import { ApprovedDemoCredentialsBox } from './DemoCredentialsPanel';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function EmailAuthForm({
  activeTab,
  switchTab,
  email,
  setEmail,
  password,
  setPassword,
  name,
  setName,
  phone,
  handlePhoneChange,
  address,
  setAddress,
  regOtp,
  setRegOtp,
  regOtpSent,
  resetOtp,
  setResetOtp,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  resetOtpSent,
  loading,
  otpLoading,
  fieldErrors,
  setFieldErrors,
  handleLoginSubmit,
  handleSendRegistrationOtp,
  handleRegisterSubmit,
  handleSendResetOtp,
  handleResetSubmit,
  dpdpConsent,
  setDpdpConsent
}) {
  const [detectingAddressGps, setDetectingAddressGps] = useState(false);

  const handleDetectRegisterGps = () => {
    if (!('geolocation' in navigator)) {
      setFieldErrors(prev => ({ ...prev, address: 'GPS is not supported by your browser.' }));
      return;
    }
    setDetectingAddressGps(true);
    setFieldErrors(prev => ({ ...prev, address: null }));

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let resolvedAddress = `${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`;
        try {
          const res = await fetch(`/api/reverse-geocode?lat=${lat}&lon=${lng}&zoom=18`);
          if (res.ok) {
            const data = await res.json();
            if (data?.display_name) {
              resolvedAddress = data.display_name.split(',').slice(0, 4).join(',').trim();
            }
          }
        } catch {}
        setAddress(resolvedAddress);
        setDetectingAddressGps(false);
      },
      () => {
        setDetectingAddressGps(false);
        setFieldErrors(prev => ({
          ...prev,
          address: 'Unable to get GPS location. Please allow location access or enter your address manually.'
        }));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (activeTab === 'login' || activeTab === 'admin') {
    return (
      <form onSubmit={handleLoginSubmit} className="space-y-3.5 text-xs">
        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            {activeTab === 'admin' ? 'Official Municipal Officer Email' : 'Email Address'} <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                if (EMAIL_REGEX.test(e.target.value.trim())) {
                  setFieldErrors(prev => ({ ...prev, email: null }));
                }
              }}
              placeholder={activeTab === 'admin' ? 'admin@civicpulse.gov' : 'citizen@example.com'}
              className={`w-full pl-9 pr-3 py-2.5 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.email ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.email && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.email}</span>}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-700 dark:text-slate-200 font-semibold">
              Password <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            {activeTab === 'login' && (
              <button
                type="button"
                onClick={() => switchTab('forgot')}
                className="text-[11px] text-[#0F2D52] dark:text-sky-400 hover:underline font-semibold"
              >
                Forgot Password?
              </button>
            )}
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`w-full pl-9 pr-3 py-2.5 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.password ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.password && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.password}</span>}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full mt-2 py-2.5 px-4 font-bold rounded-lg text-white bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-sky-600 dark:hover:bg-sky-500 shadow-sm transition-colors flex items-center justify-center gap-2"
        >
          {loading ? (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : activeTab === 'admin' ? (
            <>
              <Shield className="w-4 h-4" />
              Sign In as Municipal Officer
            </>
          ) : (
            <>
              Sign In with Password
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        {activeTab === 'login' && <ApprovedDemoCredentialsBox />}
      </form>
    );
  }

  if (activeTab === 'register') {
    return (
      <div className="space-y-3 text-xs">
        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Full Name <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              disabled={regOtpSent}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Ramesh Chandra"
              className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.name ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.name && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.name}</span>}
        </div>

        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Mobile Number (10 Digits) <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              required
              maxLength={10}
              disabled={regOtpSent}
              value={phone}
              onChange={handlePhoneChange}
              placeholder="e.g. 9876543210 (digits only)"
              className={`w-full pl-9 pr-14 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.phone ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 dark:text-slate-500">
              {phone.length}/10
            </span>
          </div>
          {fieldErrors.phone && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.phone}</span>}
        </div>

        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Residential Locality / Address <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <button
              type="button"
              disabled={regOtpSent || detectingAddressGps}
              onClick={handleDetectRegisterGps}
              title="Click to detect your location using GPS"
              aria-label="Detect location with GPS"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#0F2D52] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
            >
              <MapPin className={`w-4 h-4 ${detectingAddressGps ? 'animate-pulse text-sky-600 dark:text-sky-300' : ''}`} />
            </button>
            <input
              type="text"
              required
              disabled={regOtpSent}
              value={address}
              onChange={e => setAddress(e.target.value)}
              placeholder="House/Apartment #, Street, Colony (or click GPS icon)"
              className={`w-full pl-10 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.address ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.address && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.address}</span>}
        </div>

        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Email Address (Verification Code Destination) <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              disabled={regOtpSent}
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="name@example.com"
              className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.email ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.email && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.email}</span>}
        </div>

        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Create Password <span className="text-red-600 dark:text-red-400">*</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 ml-1 font-normal">(min. 6 characters)</span>
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              disabled={regOtpSent}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.password ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.password && <span className="text-[11px] text-red-600 dark:text-red-400 mt-1 block">{fieldErrors.password}</span>}
        </div>

        {regOtpSent ? (
          <form onSubmit={handleRegisterSubmit} className="pt-2 space-y-3">
            <div className="p-3 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl space-y-2">
              <label className="block text-[#0F2D52] dark:text-sky-200 font-semibold text-xs">
                Enter 6-Digit Email Verification Code
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  value={regOtp}
                  onChange={e => setRegOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full pl-9 pr-24 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono text-center tracking-widest text-base focus:outline-none focus:border-[#0F2D52] dark:focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={handleSendRegistrationOtp}
                  disabled={otpLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[10px] text-[#0F2D52] dark:text-sky-400 hover:underline bg-slate-100 dark:bg-slate-800 rounded font-semibold"
                >
                  Resend Code
                </button>
              </div>
              {fieldErrors.regOtp && <span className="text-[11px] text-red-600 dark:text-red-400 block">{fieldErrors.regOtp}</span>}
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(dpdpConsent)}
                onChange={e => setDpdpConsent && setDpdpConsent(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-[#0F2D52] dark:text-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500"
              />
              <span>
                I consent to CivicPulse processing my name, contact details, and GPS coordinates for grievance redressal under the <strong>DPDP Act 2023</strong>.
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 font-bold rounded-lg text-white bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-sky-600 dark:hover:bg-sky-500 shadow-sm transition-all flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Verify OTP &amp; Create Member Account
                </>
              )}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={handleSendRegistrationOtp}
            disabled={otpLoading}
            className="w-full mt-2 py-2.5 px-4 font-bold rounded-lg text-white bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-sky-600 dark:hover:bg-sky-500 shadow-sm transition-all flex items-center justify-center gap-2"
          >
            {otpLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send Verification Code to Email
          </button>
        )}

        <div className="text-center pt-2">
          <span className="text-slate-500 dark:text-slate-400 text-xs">Already have an account? </span>
          <button type="button" onClick={() => switchTab('login')} className="text-[#0F2D52] dark:text-sky-400 hover:underline font-bold text-xs">
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (activeTab === 'forgot') {
    return (
      <div className="space-y-3 text-xs">
        <div className="flex items-center gap-2 pb-1 text-slate-700 dark:text-slate-300">
          <button type="button" onClick={() => switchTab('login')} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">Reset Account Password</h3>
        </div>

        <div>
          <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
            Registered Email Address <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              disabled={resetOtpSent}
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your registered email"
              className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                fieldErrors.email ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
              }`}
            />
          </div>
          {fieldErrors.email && <span className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 block">{fieldErrors.email}</span>}
        </div>

        {!resetOtpSent ? (
          <button
            type="button"
            onClick={handleSendResetOtp}
            disabled={otpLoading}
            className="w-full mt-2 py-2.5 px-4 font-bold rounded-lg text-white bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-sky-600 dark:hover:bg-sky-500 transition-all flex items-center justify-center gap-2"
          >
            {otpLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send Password Reset Code to Email
          </button>
        ) : (
          <form onSubmit={handleResetSubmit} className="space-y-3 pt-1">
            <div>
              <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
                Enter 6-Digit Reset Code Sent to Email <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  value={resetOtp}
                  onChange={e => setResetOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full pl-9 pr-24 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white font-mono text-center tracking-widest text-base focus:outline-none focus:border-[#0F2D52] dark:focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={handleSendResetOtp}
                  disabled={otpLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[10px] text-[#0F2D52] dark:text-sky-400 bg-slate-100 dark:bg-slate-700 rounded font-semibold"
                >
                  Resend
                </button>
              </div>
              {fieldErrors.resetOtp && <span className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 block">{fieldErrors.resetOtp}</span>}
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
                New Password <span className="text-red-600 dark:text-red-400">*</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 ml-1 font-normal">(min. 6 characters)</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                    fieldErrors.newPassword ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
                  }`}
                />
              </div>
              {fieldErrors.newPassword && <span className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 block">{fieldErrors.newPassword}</span>}
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-200 font-semibold mb-1">
                Confirm New Password <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 ${
                    fieldErrors.confirmPassword ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:border-[#0F2D52] dark:focus:border-sky-500 focus:ring-[#0F2D52] dark:focus:ring-sky-500'
                  }`}
                />
              </div>
              {fieldErrors.confirmPassword && <span className="text-[11px] text-red-600 dark:text-red-400 mt-0.5 block">{fieldErrors.confirmPassword}</span>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 font-bold rounded-lg text-white bg-[#0F2D52] hover:bg-[#163d6e] dark:bg-sky-600 dark:hover:bg-sky-500 transition-all flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Verify Code &amp; Update Password
                </>
              )}
            </button>
          </form>
        )}

        <div className="text-center pt-2">
          <button type="button" onClick={() => switchTab('login')} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs inline-flex items-center gap-1">
            <ChevronLeft className="w-3.5 h-3.5" /> Return to Sign In
          </button>
        </div>
      </div>
    );
  }

  return null;
}
