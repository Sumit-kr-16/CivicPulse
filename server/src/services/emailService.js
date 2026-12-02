import nodemailer from 'nodemailer';

let mailTransporter = null;

const SMTP_TIMEOUT_MS = 6000;

if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  mailTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
} else if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
  mailTransporter = nodemailer.createTransport({
    service: 'gmail',
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD
    }
  });
}

function getDefaultFromAddress() {
  if (process.env.SMTP_FROM) return process.env.SMTP_FROM;
  const senderEmail = process.env.GMAIL_USER || process.env.SMTP_USER || 'noreply@civicpulse.gov';
  return `"CivicPulse Municipal Portal" <${senderEmail}>`;
}

function getSenderEmail() {
  return process.env.SMTP_FROM_EMAIL || process.env.GMAIL_USER || process.env.SMTP_USER || 'noreply@civicpulse.gov';
}

function isEmailSuppressed() {
  if (process.env.DISABLE_LIVE_EMAIL === 'true') return true;
  return process.env.NODE_ENV === 'test' && process.env.ALLOW_TEST_EMAILS !== 'true';
}

export function isLiveEmailActive() {
  if (isEmailSuppressed()) return false;
  return Boolean(
    (process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN) ||
      process.env.BREVO_API_KEY ||
      process.env.RESEND_API_KEY ||
      process.env.EMAIL_WEBHOOK_URL ||
      mailTransporter
  );
}

function encodeBase64Url(input) {
  return Buffer.from(input, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sendViaGmailRestApi({ to, subject, text, html }) {
  const clientId = (process.env.GMAIL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GMAIL_CLIENT_SECRET || '').trim();
  const refreshToken = (process.env.GMAIL_REFRESH_TOKEN || '').trim();
  if (!clientId || !clientSecret || !refreshToken) return null;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  if (!tokenRes.ok) {
    const errBody = await tokenRes.text();
    throw new Error(`Gmail OAuth token error ${tokenRes.status}: ${errBody}`);
  }
  const { access_token: accessToken } = await tokenRes.json();

  const from = getDefaultFromAddress();
  const boundary = `civicpulse_${Date.now().toString(36)}`;
  const mimeLines = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    html
      ? `Content-Type: multipart/alternative; boundary="${boundary}"`
      : 'Content-Type: text/plain; charset="UTF-8"',
    '',
    ...(html
      ? [
          `--${boundary}`,
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          text,
          `--${boundary}`,
          'Content-Type: text/html; charset="UTF-8"',
          '',
          html,
          `--${boundary}--`
        ]
      : [text])
  ];

  const raw = encodeBase64Url(mimeLines.join('\r\n'));
  const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw })
  });

  if (!sendRes.ok) {
    const errBody = await sendRes.text();
    throw new Error(`Gmail REST API error ${sendRes.status}: ${errBody}`);
  }
  return 'gmail-rest-api';
}

async function sendViaHttpsApi({ to, subject, text, html }) {
  // 0. Official Gmail REST API over HTTPS 443 (permanent, works on Railway Free/Trial)
  const gmailResult = await sendViaGmailRestApi({ to, subject, text, html });
  if (gmailResult) return gmailResult;
  // 1. Brevo Transactional Email API (HTTPS 443 — works on Railway Free/Trial)
  if (process.env.BREVO_API_KEY) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY.trim(),
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        sender: { name: 'CivicPulse Municipal Portal', email: getSenderEmail() },
        to: [{ email: to }],
        subject,
        htmlContent: html || `<pre>${text}</pre>`,
        textContent: text
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Brevo API ${res.status}: ${errText}`);
    }
    return 'brevo';
  }

  // 2. Resend Email API (HTTPS 443 — works on Railway Free/Trial)
  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'CivicPulse <onboarding@resend.dev>',
        to: [to],
        subject,
        html: html || `<pre>${text}</pre>`,
        text
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend API ${res.status}: ${errText}`);
    }
    return 'resend';
  }

  // 3. Custom HTTPS Webhook (e.g. Google Apps Script Web App on your Gmail)
  if (process.env.EMAIL_WEBHOOK_URL) {
    const res = await fetch(process.env.EMAIL_WEBHOOK_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: process.env.EMAIL_WEBHOOK_SECRET || '',
        to,
        subject,
        text,
        html
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Email webhook ${res.status}: ${errText}`);
    }
    return 'webhook';
  }

  return null;
}

export async function sendMailOtp(email, code, purpose = 'verification') {
  const isReset = purpose === 'reset';
  const actionTitle = isReset ? 'Password Reset Verification' : 'New Member Registration Verification';
  const actionDescription = isReset
    ? 'You requested a secure 6-digit verification code to reset your account password on the CivicPulse portal.'
    : 'You are registering a new citizen account on the CivicPulse portal. Please verify your email with the 6-digit code below.';

  console.log(`\n======================================================`);
  console.log(`[CIVICPULSE SECURE EMAIL SERVICE]`);
  console.log(`Recipient:   ${email}`);
  console.log(`Purpose:     ${actionTitle}`);
  console.log(`Subject:     Your CivicPulse 6-Digit ${isReset ? 'Password Reset' : 'Verification'} Code`);
  console.log(`Secret OTP:  >>> ${code} <<<`);
  console.log(`Time:        ${new Date().toLocaleTimeString()} (Valid for 10 minutes)`);
  console.log(`======================================================\n`);

  const subject = `Your CivicPulse ${isReset ? 'Password Reset' : 'Verification'} Code: ${code}`;
  const text = `Your CivicPulse ${isReset ? 'password reset' : 'registration verification'} code is: ${code}. This code is valid for 10 minutes.`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h2 style="color: #0284c7; margin: 0; font-size: 24px; font-weight: 800;">CivicPulse</h2>
        <p style="color: #64748b; font-size: 12px; margin: 4px 0 0; text-transform: uppercase; letter-spacing: 1px;">Public Grievance & Civic Issue Reporting System</p>
      </div>
      <p style="color: #1e293b; font-size: 14px; font-weight: 600;">${actionTitle}</p>
      <p style="color: #475569; font-size: 13px; line-height: 1.6;">
        ${actionDescription}
      </p>
      <div style="background-color: #f0f9ff; border: 2px dashed #38bdf8; border-radius: 14px; padding: 20px; text-align: center; margin: 24px 0;">
        <span style="font-size: 36px; font-weight: 800; font-family: monospace; letter-spacing: 8px; color: #0369a1;">${code}</span>
        <p style="margin: 8px 0 0; font-size: 11px; color: #0284c7; font-weight: 600;">Valid for 10 minutes • Keep this code confidential</p>
      </div>
      <p style="color: #64748b; font-size: 12px; line-height: 1.5;">
        If you did not initiate this request, please contact your municipal administrator immediately.
      </p>
      <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0;" />
      <p style="color: #94a3b8; font-size: 11px; text-align: center; margin: 0;">
        CivicPulse Municipal Corporation • Automated Security Notification
      </p>
    </div>
  `;

  if (isEmailSuppressed()) {
    return { delivered: false, provider: 'test-suppressed' };
  }

  try {
    const httpsProvider = await sendViaHttpsApi({ to: email.trim(), subject, text, html });
    if (httpsProvider) {
      console.log(`[CIVICPULSE SECURE EMAIL SERVICE] Email dispatched via ${httpsProvider} to ${email}`);
      return { delivered: true, provider: httpsProvider };
    }
  } catch (err) {
    console.error(`[CIVICPULSE SECURE EMAIL SERVICE] HTTPS Email API error:`, err.message);
    if (!mailTransporter) {
      return { delivered: false, provider: 'https', error: err.message };
    }
  }

  if (mailTransporter) {
    try {
      await mailTransporter.sendMail({
        from: getDefaultFromAddress(),
        to: email.trim(),
        subject,
        text,
        html
      });
      console.log(`[CIVICPULSE SECURE EMAIL SERVICE] Email dispatched via SMTP to ${email}`);
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      console.error(`[CIVICPULSE SECURE EMAIL SERVICE] SMTP Delivery failed:`, err.message);
      return { delivered: false, provider: 'smtp', error: err.message };
    }
  }

  return { delivered: false, provider: 'simulation' };
}

export function sendOfficeAlertEmail(complaint, routedOffice) {
  if (!routedOffice) return;
  console.log(
    `\n[UBER H3 OFFICE ALERT] Complaint ${complaint.id} (${complaint.severity || 'Medium'})` +
      `\n  -> Nearest Office : ${routedOffice.name} (${routedOffice.email})` +
      `\n  -> Distance       : ${routedOffice.distanceMeters} meters (${routedOffice.bearingFromOffice} from office)` +
      `\n  -> Office GPS     : ${routedOffice.officeLatitude}, ${routedOffice.officeLongitude}` +
      `\n  -> Complaint GPS  : ${complaint.latitude}, ${complaint.longitude}` +
      `\n  -> H3 Hex (Res 7) : ${routedOffice.complaintH3Res7} (Ring dist: ${routedOffice.h3RingDistance ?? 'N/A'})` +
      `\n  -> Maps Link      : ${routedOffice.mapsUrl}\n`
  );

  if (!routedOffice.email || isEmailSuppressed()) return;

  const subject = `[CivicPulse Alert] ${complaint.id}: ${complaint.issueTitle} (${routedOffice.distanceMeters}m ${routedOffice.bearingFromOffice})`;
  const text =
    `New grievance ${complaint.id} (${complaint.severity}) reported ${routedOffice.distanceMeters} meters ${routedOffice.bearingFromOffice} from ${routedOffice.name}.\n` +
    `Address: ${complaint.address}\n` +
    `Complaint GPS: ${complaint.latitude}, ${complaint.longitude}\n` +
    `Office GPS: ${routedOffice.officeLatitude}, ${routedOffice.officeLongitude}\n` +
    `H3 Cell (Res 7 / Res 9): ${routedOffice.complaintH3Res7} / ${routedOffice.complaintH3Res9}\n` +
    `Google Maps: ${routedOffice.mapsUrl}`;

  sendViaHttpsApi({ to: routedOffice.email, subject, text })
    .then(provider => {
      if (!provider && mailTransporter) {
        return mailTransporter.sendMail({
          from: getDefaultFromAddress(),
          to: routedOffice.email,
          subject,
          text
        });
      }
    })
    .catch(err => console.warn('[H3 OFFICE ALERT EMAIL NOTE]', err.message));
}
