import * as webpush from 'web-push';
import {
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  WHATSAPP_ACCESS_TOKEN,
  WHATSAPP_PHONE_NUMBER_ID
} from '../config/env.js';
import { db } from '../db/index.js';

let vapidConfigured = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails('mailto:alerts@civicpulse.gov', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidConfigured = true;
  } catch (err) {
    console.warn('[VAPID CONFIG NOTE]', err.message);
  }
}

/**
 * Unified Notification Dispatcher:
 * 1. Persists in-app notification to `user_notifications`
 * 2. Sends Web Push (if VAPID keys + subscription exist; otherwise logs locally)
 */
export async function notifyUser({ userId, complaintId = null, title, message, type = 'info' }) {
  if (!userId) return null;
  const saved = await db.createUserNotification({ userId, complaintId, title, message, type });

  if (vapidConfigured) {
    try {
      const subs = await db.getPushSubscriptions(userId);
      await Promise.allSettled(
        subs.map(sub =>
          webpush.sendNotification(sub, JSON.stringify({ title, body: message, complaintId, type }))
        )
      );
    } catch (err) {
      console.warn('[WEB PUSH NOTE]', err.message);
    }
  }
  return saved;
}

/**
 * Send WhatsApp Cloud API reply (or local console simulation when unconfigured).
 */
export async function sendWhatsappReply(toPhone, text) {
  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.log(`[WHATSAPP BOT SIMULATION -> ${toPhone}]: ${text}`);
    return { simulated: true, to: toPhone, text };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(WHATSAPP_PHONE_NUMBER_ID)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toPhone,
          type: 'text',
          text: { body: text }
        })
      }
    );
    return { simulated: false, ok: res.ok, status: res.status };
  } catch (err) {
    console.warn('[WHATSAPP API NOTE]', err.message);
    return { simulated: true, error: err.message };
  }
}
