import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { PORT, UPLOADS_DIR, CLIENT_DIST, CORS_ORIGINS, DEMO_MODE } from './src/config/env.js';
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

// Modular API Routes
app.use('/api', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/me', meRoutes);
app.use('/api/webhooks/whatsapp', whatsappWebhook);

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
  app.listen(PORT, () => {
    console.log(`CivicPulse Backend Server running on http://localhost:${PORT} (DEMO_MODE=${DEMO_MODE})`);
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
