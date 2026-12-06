import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { PORT, UPLOADS_DIR, CLIENT_DIST, CORS_ORIGINS, DEMO_MODE, IS_STAGING, USE_POSTGRES, SQLITE_DB_PATH, DATABASE_URL } from './src/config/env.js';
import { wrapRouterAsync } from './src/middleware/validate.js';
import { rateLimitMiddleware, telemetryAndCompressionMiddleware } from './src/middleware/systemDesign.js';
import { isLiveEmailActive } from './src/services/emailService.js';
import publicRoutes from './src/routes/publicRoutes.js';
import authRoutes from './src/routes/authRoutes.js';
import complaintRoutes from './src/routes/complaintRoutes.js';
import adminRoutes from './src/routes/adminRoutes.js';
import meRoutes from './src/routes/meRoutes.js';
import whatsappWebhook from './src/routes/whatsappWebhook.js';
import { startSlaWorker } from './src/jobs/slaWorker.js';
import { warmUpYoloWorker } from './src/services/yoloTriageService.js';

import { db } from './src/db/index.js';

const app = express();
app.set('trust proxy', 1);

// Security & Core Middleware (keep strict-origin-when-cross-origin so OSM tile servers receive Referer)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);
app.use(
  cors({
    origin: CORS_ORIGINS,
    credentials: true
  })
);
app.use(cookieParser());
app.use(
  express.json({
    limit: '25mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use('/api', telemetryAndCompressionMiddleware);
app.use('/api', rateLimitMiddleware({ windowMs: 60_000, maxRequests: 180 }));

// Static uploads folder
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
app.use('/uploads', express.static(UPLOADS_DIR));
app.get('/uploads/:filename', async (req, res) => {
  try {
    const file = await db.getMediaFile?.(req.params.filename);
    if (!file) return res.status(404).json({ error: 'Image not found' });
    res.setHeader('Content-Type', file.contentType || 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(Buffer.from(file.dataBase64, 'base64'));
  } catch {
    return res.status(500).end();
  }
});

// Modular API Routes (wrapped for Express 4 async error forwarding)
app.use('/api', wrapRouterAsync(publicRoutes));
app.use('/api/auth', wrapRouterAsync(authRoutes));
app.use('/api/complaints', wrapRouterAsync(complaintRoutes));
app.use('/api/admin', wrapRouterAsync(adminRoutes));
app.use('/api/me', wrapRouterAsync(meRoutes));
app.use('/api/webhooks/whatsapp', wrapRouterAsync(whatsappWebhook));

// Centralized Express error middleware (handles async errors forwarded via next(err))
app.use((err, req, res, _next) => {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');
  const isDbTransient =
    ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', '57P01', '53300', '08006', '08001'].includes(code) ||
    /Connection terminated|connection timeout|ECONNRESET|ETIMEDOUT|too many clients/i.test(msg);

  if (isDbTransient) {
    console.warn(`[API DB UNAVAILABLE] ${req.method} ${req.originalUrl}: ${msg}`);
    if (res.headersSent) return;
    return res.status(503).json({
      error: 'Database temporarily unavailable. Please retry shortly.',
      code: 'DB_UNAVAILABLE'
    });
  }

  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  console.error(`[API ERROR] ${req.method} ${req.originalUrl}:`, msg || err);
  if (res.headersSent) return;
  return res.status(status).json({
    error: status === 500 ? 'Internal server error' : msg
  });
});

// Serve frontend dist if available
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

export async function initApp() {
  await db.ready;
  return app;
}

if (process.env.NODE_ENV !== 'test') {
  const dbLabel = USE_POSTGRES
    ? `postgresql (host=${(() => { try { return new URL(DATABASE_URL).hostname; } catch { return 'unknown'; } })()})`
    : `sqlite (path=${SQLITE_DB_PATH})`;
  app.listen(PORT, () => {
    console.log(`CivicPulse Backend Server running on http://localhost:${PORT} (DEMO_MODE=${DEMO_MODE}, STAGING=${IS_STAGING})`);
    console.log(`[DB] Driver: ${dbLabel}`);
    console.log(`[STORAGE] Uploads Dir: ${UPLOADS_DIR}`);
    if (process.env.RUN_WORKERS !== 'false') {
      startSlaWorker();
    } else {
      console.log('[SLA WORKER] Disabled on API node (RUN_WORKERS=false); run workerRunner.js separately');
    }
    if (!process.env.YOLO_SERVICE_URL) {
      warmUpYoloWorker();
    } else {
      console.log(`[YOLO11s] Using distributed AI microservice: ${process.env.YOLO_SERVICE_URL}`);
    }
    if (isLiveEmailActive()) {
      console.log('[EMAIL SERVICE] Live Email Delivery: ACTIVE (Sending real emails to recipients)');
    } else {
      console.log('[EMAIL SERVICE] Live Email Delivery: SIMULATION MODE (No SMTP credentials configured in server/.env)');
    }
  });
}

export { app };
