/**
 * Local Zero-Key WhatsApp Bot Simulator
 * Run: node server/scripts/simulateWhatsApp.js
 */
const BASE = process.env.CIVICPULSE_URL || 'http://localhost:5000';
const senderPhone = '919825099999';

async function sendWebhook(message) {
  const res = await fetch(`${BASE}/api/webhooks/whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [{ from: senderPhone, ...message }]
              }
            }
          ]
        }
      ]
    })
  });
  return res.json();
}

console.log('1. Sending WhatsApp photo message...');
const step1 = await sendWebhook({
  type: 'image',
  image: {
    id: 'sim-img-001',
    url: '/uploads/simulated-pothole.webp',
    caption: 'Broken Drain & Pothole near Market'
  }
});
console.log('Step 1 response:', step1);

console.log('2. Sending WhatsApp location pin...');
const step2 = await sendWebhook({
  type: 'location',
  location: {
    latitude: 21.1702,
    longitude: 72.8311,
    name: 'Adajan Patia',
    address: 'Adajan Patia, Surat, Gujarat'
  }
});
console.log('Step 2 response:', step2);

if (step2.complaintId) {
  console.log(`3. Verifying PII-safe public tracker /api/public/track/${step2.complaintId}...`);
  const trackRes = await fetch(`${BASE}/api/public/track/${encodeURIComponent(step2.complaintId)}`);
  const trackData = await trackRes.json();
  console.log('Public Tracker response:', JSON.stringify(trackData, null, 2));
}
