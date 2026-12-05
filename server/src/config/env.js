import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_ROOT = path.resolve(__dirname, '..', '..');
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

export const PORT = process.env.PORT || 5000;
export const JWT_SECRET = process.env.JWT_SECRET || 'civicpulse_secret_key_2026';
export const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || `${JWT_SECRET}_refresh`;
export const DEMO_MODE = process.env.DEMO_MODE !== 'false';
const railwayOrigin = process.env.RAILWAY_PUBLIC_DOMAIN
  ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN.trim()}`
  : '';
export const CORS_ORIGINS = (
  process.env.CORS_ORIGIN ||
  [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:5000',
    railwayOrigin
  ]
    .filter(Boolean)
    .join(',')
)
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

export const DATA_DIR = path.join(SERVER_ROOT, 'data');
export const UPLOADS_DIR = path.join(SERVER_ROOT, 'uploads');
export const CLIENT_DIST = path.resolve(SERVER_ROOT, '..', 'client', 'dist');
export const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
export const USE_POSTGRES = process.env.NODE_ENV !== 'test' && Boolean(DATABASE_URL);

export const STORAGE_PROVIDER = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();
export const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
export const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
export const RESOLUTION_GEOFENCE_METERS = Math.max(10, Number(process.env.RESOLUTION_GEOFENCE_METERS) || 50);
export const PUBLIC_APP_URL = (
  process.env.PUBLIC_APP_URL ||
  railwayOrigin ||
  `http://localhost:${PORT}`
)
  .trim()
  .replace(/\/+$/, '');
export const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || '').trim();
export const VAPID_PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || '').trim();
export const WHATSAPP_VERIFY_TOKEN = (process.env.WHATSAPP_VERIFY_TOKEN || 'civicpulse_wa_verify_2026').trim();
export const WHATSAPP_ACCESS_TOKEN = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
export const WHATSAPP_PHONE_NUMBER_ID = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
export const WHATSAPP_APP_SECRET = (process.env.WHATSAPP_APP_SECRET || '').trim();
export const S3_CONFIG = {
  endpoint: (process.env.S3_ENDPOINT || '').trim() || undefined,
  bucket: (process.env.S3_BUCKET || '').trim(),
  region: (process.env.S3_REGION || 'auto').trim(),
  accessKeyId: (process.env.S3_ACCESS_KEY_ID || '').trim(),
  secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || '').trim(),
  publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
};
