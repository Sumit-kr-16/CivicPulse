import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PORT, DEMO_MODE, JWT_REFRESH_SECRET } from '../config/env.js';
import { db } from '../db/index.js';
import {
  authenticateToken,
  issueJwtForUser,
  issueRefreshTokenCookie,
  clearRefreshTokenCookie,
  hashRefreshToken,
  REFRESH_COOKIE_NAME
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { isLiveEmailActive, sendMailOtp } from '../services/emailService.js';

const router = Router();
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  phone: z.string().optional().default(''),
  address: z.string().trim().min(3, 'Please enter your locality / residential address'),
  otp: z.string().trim().length(6, '6-digit verification code is required'),
  organizationId: z.string().optional().default('org_gov_default'),
  dpdpConsent: z.boolean().refine(v => v === true, 'DPDP Act 2023 data processing consent is required')
});

router.post('/send-otp', async (req, res) => {
  const { email, purpose } = req.body;
  if (!email || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address (e.g. name@example.com)' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const existingUser = await db.findUserByEmail(cleanEmail);

  if (purpose === 'reset') {
    if (!existingUser || existingUser.deletedAt) {
      return res.status(404).json({ error: 'No active account registered with this email address.' });
    }
  } else if (purpose === 'register') {
    if (DEMO_MODE) {
      return res.status(403).json({
        error: 'Open registration is disabled in Demo Mode. Please sign in using an approved Email, Google, or DigiLocker demo account.'
      });
    }
    if (existingUser && !existingUser.deletedAt) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }
  }

  const code = await db.generateOtp(cleanEmail);
  const mailResult = await sendMailOtp(cleanEmail, code, purpose || 'verification');

  if (isLiveEmailActive() && !mailResult.delivered) {
    return res.status(502).json({
      error: `Email delivery failed (${mailResult.error || 'SMTP blocked on host'}). Please configure BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL.`
    });
  }

  res.json({
    success: true,
    message: `A 6-digit verification code has been dispatched to ${cleanEmail}. Please check your email inbox.`
  });
});

router.post('/verify-otp', async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ error: 'Email and 6-digit verification code are required' });
  }
  const isValid = await db.verifyOtp(email, otp);
  if (!isValid) {
    return res.status(400).json({ error: 'Invalid or expired OTP code. Please request a new verification code.' });
  }
  res.json({ verified: true, message: 'Email verified successfully.' });
});

router.post('/reset-password', async (req, res) => {
  const { email, otp, newPassword } = req.body;
  if (!email || !otp || !newPassword) {
    return res.status(400).json({ error: 'Email, verification code, and new password are required' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long' });
  }
  const isOtpValid = await db.verifyOtp(email, otp);
  if (!isOtpValid) {
    return res.status(400).json({ error: 'Invalid or expired verification code. Please request a new code.' });
  }

  const updatedUser = await db.updatePassword(email, newPassword);
  if (!updatedUser) {
    return res.status(404).json({ error: 'No account found with this email' });
  }

  await db.logAuthVerification({
    userId: updatedUser.id,
    email: updatedUser.email,
    provider: 'email_otp',
    verificationMode: isLiveEmailActive() ? 'live' : 'sandbox',
    verified: true
  });

  res.json({
    success: true,
    message: 'Your password has been reset successfully. Please sign in with your new password.'
  });
});

router.post('/register', async (req, res, next) => {
  if (DEMO_MODE) {
    return res.status(403).json({
      error: 'Open registration is disabled in Demo Mode. Only approved Email, Google, and DigiLocker demo accounts are allowed.'
    });
  }
  next();
}, validateBody(registerSchema), async (req, res) => {
  const { name, email, password, phone, address, otp, organizationId } = req.body;
  const cleanEmail = email.toLowerCase().trim();

  const existing = await db.findUserByEmail(cleanEmail);
  if (existing && !existing.deletedAt) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const isOtpValid = await db.verifyOtp(cleanEmail, otp);
  if (!isOtpValid) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }

  const user = await db.createUser({
    name,
    email: cleanEmail,
    password,
    phone,
    address,
    role: 'citizen',
    authProvider: 'local',
    organizationId: organizationId || 'org_gov_default',
    dpdpConsentAt: new Date().toISOString()
  });

  await db.logAuthVerification({
    userId: user.id,
    email: user.email,
    provider: 'email_otp',
    verificationMode: isLiveEmailActive() ? 'live' : 'sandbox',
    verified: true
  });
  await db.logAudit({
    organizationId: user.organizationId,
    actorId: user.id,
    actorRole: user.role,
    action: 'CITIZEN_REGISTERED',
    entityType: 'user',
    entityId: user.id,
    details: { dpdpConsentAt: user.dpdpConsentAt }
  });

  const token = issueJwtForUser(user);
  await issueRefreshTokenCookie(res, user);
  res.status(201).json({ user, token });
});

router.post('/login', validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  const user = await db.findUserByEmail(email);
  if (user?.deletedAt) {
    return res.status(403).json({ error: 'This account has been deactivated under DPDP data erasure.' });
  }
  if (!user || !user.passwordHash || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password. Please check your credentials.' });
  }

  await db.logAuthVerification({
    userId: user.id,
    email: user.email,
    provider: 'password',
    verificationMode: 'live',
    verified: true
  });

  const { passwordHash, ...safeUser } = user;
  const token = issueJwtForUser(safeUser);
  await issueRefreshTokenCookie(res, safeUser);
  res.json({ user: safeUser, token });
});

router.post('/refresh', async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!refreshToken) {
    return res.status(401).json({ error: 'Refresh token missing' });
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
  } catch {
    clearRefreshTokenCookie(res);
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }

  const tokenHash = hashRefreshToken(refreshToken);
  const stored = await db.findRefreshToken(tokenHash);
  if (!stored || stored.revoked_at || Number(stored.expires_at) < Date.now()) {
    clearRefreshTokenCookie(res);
    return res.status(401).json({ error: 'Refresh token revoked or expired' });
  }

  const user = await db.findUserById(decoded.id);
  if (!user || user.deletedAt) {
    await db.revokeRefreshToken(tokenHash);
    clearRefreshTokenCookie(res);
    return res.status(403).json({ error: 'Account unavailable or deactivated' });
  }

  // Rotate refresh token
  await db.revokeRefreshToken(tokenHash);
  const { passwordHash, ...safeUser } = user;
  const token = issueJwtForUser(safeUser);
  await issueRefreshTokenCookie(res, safeUser);
  res.json({ user: safeUser, token });
});

router.post('/logout', async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (refreshToken) {
    await db.revokeRefreshToken(hashRefreshToken(refreshToken));
  }
  clearRefreshTokenCookie(res);
  res.json({ ok: true });
});

router.get('/me', authenticateToken, async (req, res) => {
  const user = await db.findUserById(req.user.id);
  if (!user || user.deletedAt) return res.status(404).json({ error: 'User not found' });
  const { passwordHash, ...safeUser } = user;
  res.json({ user: safeUser });
});

router.get('/providers', (req, res) => {
  res.json({
    demoMode: DEMO_MODE,
    email: { mode: 'live' },
    google: {
      mode: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? 'live' : 'sandbox'
    },
    digilocker: {
      mode: process.env.DIGILOCKER_CLIENT_ID && process.env.DIGILOCKER_CLIENT_SECRET ? 'live' : 'sandbox'
    }
  });
});

router.post('/oauth/google', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid Google email address (e.g. aarav.mehta@gmail.com)' });
  }
  if (!password) {
    return res.status(400).json({ error: 'Google account password is required' });
  }

  const cleanEmail = email.trim().toLowerCase();
  const user = await db.findUserByEmail(cleanEmail);
  if (user?.deletedAt) {
    return res.status(403).json({ error: 'This account has been deactivated under DPDP data erasure.' });
  }
  if (!user || user.authProvider !== 'google' || !user.passwordHash || !bcrypt.compareSync(password, user.passwordHash)) {
    await db.logAuthVerification({
      userId: user?.id || null,
      email: cleanEmail,
      provider: 'google_oauth',
      verificationMode: 'sandbox',
      verified: false
    });
    return res.status(401).json({
      error: 'Invalid Google credentials. Only approved Google demo accounts (e.g. aarav.mehta@gmail.com) are allowed.'
    });
  }

  await db.logAuthVerification({
    userId: user.id,
    email: user.email,
    provider: 'google_oauth',
    verificationMode: 'sandbox',
    verified: true
  });

  const { passwordHash, ...safeUser } = user;
  const token = issueJwtForUser(safeUser);
  await issueRefreshTokenCookie(res, safeUser);
  res.status(200).json({ user: safeUser, token, isNew: false, provider: 'google' });
});

router.get('/google', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const baseUrl = process.env.APP_BASE_URL || `http://localhost:${PORT}`;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(501).json({ error: 'Google OAuth credentials not configured; use /api/auth/oauth/google' });
  }
  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account'
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

router.get('/google/callback', async (req, res) => {
  const { code } = req.query;
  const baseUrl = process.env.APP_BASE_URL || `http://localhost:${PORT}`;
  if (!code) return res.redirect('/?auth_error=Google+authorization+cancelled');

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${baseUrl}/api/auth/google/callback`,
        grant_type: 'authorization_code'
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error('Google token exchange failed');

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileRes.json();

    const { user } = await db.findOrCreateOAuthUser({
      email: profile.email,
      name: profile.name || profile.email.split('@')[0],
      authProvider: 'google',
      providerId: profile.id
    });
    await db.logAuthVerification({
      userId: user.id,
      email: user.email,
      provider: 'google_oauth',
      verificationMode: 'live',
      verified: true
    });
    const token = issueJwtForUser(user);
    await issueRefreshTokenCookie(res, user);
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}`);
  } catch (err) {
    res.redirect(`/?auth_error=${encodeURIComponent(err.message)}`);
  }
});

router.post('/oauth/digilocker', async (req, res) => {
  const { digilockerId, pin } = req.body;
  const cleanId = (digilockerId || '').toString().replace(/\s+/g, '').trim();
  if (!cleanId) {
    return res.status(400).json({ error: 'DigiLocker ID is required (e.g. DL-9820012345)' });
  }
  if (!pin) {
    return res.status(400).json({ error: 'DigiLocker PIN / Password is required' });
  }

  const user = await db.findUserByProviderId('digilocker', cleanId);
  if (user?.deletedAt) {
    return res.status(403).json({ error: 'This account has been deactivated under DPDP data erasure.' });
  }
  if (!user || !user.passwordHash || !bcrypt.compareSync(pin, user.passwordHash)) {
    await db.logAuthVerification({
      userId: user?.id || null,
      email: user?.email || `${cleanId.toLowerCase()}@digilocker.gov.in`,
      provider: 'digilocker_kyc',
      verificationMode: 'sandbox',
      verified: false
    });
    return res.status(401).json({
      error: 'Invalid DigiLocker ID or PIN. Fake/unregistered IDs are not permitted.'
    });
  }

  await db.logAuthVerification({
    userId: user.id,
    email: user.email,
    provider: 'digilocker_kyc',
    verificationMode: 'sandbox',
    verified: true
  });

  const { passwordHash, ...safeUser } = user;
  const token = issueJwtForUser(safeUser);
  await issueRefreshTokenCookie(res, safeUser);
  res.status(200).json({ user: safeUser, token, isNew: false, provider: 'digilocker' });
});

router.get('/digilocker', (req, res) => {
  const clientId = process.env.DIGILOCKER_CLIENT_ID;
  const baseUrl = process.env.APP_BASE_URL || `http://localhost:${PORT}`;
  if (!clientId || !process.env.DIGILOCKER_CLIENT_SECRET) {
    return res.status(501).json({ error: 'DigiLocker OAuth credentials not configured; use /api/auth/oauth/digilocker' });
  }
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: `${baseUrl}/api/auth/digilocker/callback`,
    state: 'civicpulse_digilocker'
  });
  res.redirect(`https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize?${params.toString()}`);
});

router.get('/digilocker/callback', async (req, res) => {
  const { code } = req.query;
  const baseUrl = process.env.APP_BASE_URL || `http://localhost:${PORT}`;
  if (!code) return res.redirect('/?auth_error=DigiLocker+authorization+cancelled');

  try {
    const tokenRes = await fetch('https://digilocker.meripehchaan.gov.in/public/oauth2/1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: process.env.DIGILOCKER_CLIENT_ID,
        client_secret: process.env.DIGILOCKER_CLIENT_SECRET,
        redirect_uri: `${baseUrl}/api/auth/digilocker/callback`
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error('DigiLocker token exchange failed');

    const userRes = await fetch('https://digilocker.meripehchaan.gov.in/public/oauth2/1/user', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await userRes.json();

    const { user } = await db.findOrCreateOAuthUser({
      email: `${(profile.digilockerid || 'citizen').toLowerCase()}@digilocker.gov.in`,
      name: profile.name || 'DigiLocker Citizen',
      phone: profile.mobile || '',
      authProvider: 'digilocker',
      providerId: profile.digilockerid,
      digilockerVerified: true
    });
    await db.logAuthVerification({
      userId: user.id,
      email: user.email,
      provider: 'digilocker_kyc',
      verificationMode: 'live',
      verified: true
    });
    const token = issueJwtForUser(user);
    await issueRefreshTokenCookie(res, user);
    res.redirect(`/?oauth_token=${encodeURIComponent(token)}`);
  } catch (err) {
    res.redirect(`/?auth_error=${encodeURIComponent(err.message)}`);
  }
});

export default router;
