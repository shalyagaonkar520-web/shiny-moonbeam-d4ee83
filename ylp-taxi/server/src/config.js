import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Settings come from ylp-taxi/.env (wherever the process is started from); real environment variables win.
dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.env'), quiet: true });

const env = process.env;
const num = (k, d) => (env[k] !== undefined && env[k] !== '' ? Number(env[k]) : d);
const str = (k, d = '') => (env[k] !== undefined && env[k] !== '' ? env[k] : d);
const isProd = str('NODE_ENV', 'development') === 'production';

function secret(name) {
  const v = str(name);
  if (v) {
    if (isProd && v.length < 32) throw new Error(`${name} must be at least 32 characters in production`);
    return v;
  }
  if (isProd) throw new Error(`${name} is required in production`);
  // Development only: a random secret per process. Logins reset on restart.
  return crypto.randomBytes(32).toString('hex');
}

const jwtSecret = secret('JWT_SECRET');

export const config = {
  isProd,
  port: num('PORT', 4000),
  databaseUrl: str('DATABASE_URL'),
  jwtSecret,
  otpSecret: str('OTP_SECRET') || crypto.createHash('sha256').update('otp:' + jwtSecret).digest('hex'),
  // Only these origins may make state-changing requests (CSRF guard). Same-origin is always allowed.
  allowedOrigins: str('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: str('TRUST_PROXY', isProd ? '1' : ''),

  brand: 'YLP TAXI',
  testMode: str('TEST_MODE', isProd ? 'false' : 'true') === 'true',

  // Service area: Yellapur town and a short ride around it.
  center: { lat: num('SERVICE_CENTER_LAT', 14.9651), lng: num('SERVICE_CENTER_LNG', 74.7105) },
  serviceRadiusKm: num('SERVICE_RADIUS_KM', 12),
  maxTripKm: num('MAX_TRIP_KM', 40),
  bookRatePer10Min: num('BOOK_RATE_PER_10MIN', 8), // new bookings per 10 minutes per address
  geoRatePerMin: num('GEO_RATE_PER_MIN', 60), // place search / quote requests per minute per address
  townQuery: str('TOWN_QUERY', 'Yellapur, Uttara Kannada, Karnataka'),

  // OpenStreetMap services. The public servers are for light use only.
  tileUrl: str('TILE_URL', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'),
  nominatimUrl: str('NOMINATIM_URL', 'https://nominatim.openstreetmap.org'),
  // Nominatim's usage policy: identify the app with a real contact (email or site URL). Required in production.
  nominatimContact: str('NOMINATIM_CONTACT'),
  publicUrl: str('PUBLIC_URL'),
  overpassUrl: str('OVERPASS_URL', 'https://overpass-api.de/api/interpreter'),
  routingUrl: str('ROUTING_URL', 'https://router.project-osrm.org'),
  routingTimeoutMs: num('ROUTING_TIMEOUT_MS', 6000),

  // Rides
  searchTimeoutSec: num('SEARCH_TIMEOUT_SEC', 180),
  otpTtlMin: num('OTP_TTL_MIN', 180),
  otpMaxAttempts: num('OTP_MAX_ATTEMPTS', 5),
  // Driver must be within this many metres of the pickup to verify the OTP. 0 = off.
  pickupRadiusM: num('PICKUP_RADIUS_M', 500),
  driverStaleSec: num('DRIVER_STALE_SEC', 120),

  telegram: {
    token: str('TELEGRAM_BOT_TOKEN'),
    driverChatId: str('TELEGRAM_DRIVER_CHAT_ID'),
    adminChatId: str('TELEGRAM_ADMIN_CHAT_ID'),
  },

  // First-run accounts. Read once, stored only as a bcrypt hash, must be changed at first login.
  bootstrap: {
    adminEmail: str('BOOTSTRAP_ADMIN_EMAIL'),
    adminPassword: str('BOOTSTRAP_ADMIN_PASSWORD'),
    driverEmail: str('BOOTSTRAP_DRIVER_EMAIL'),
    driverPassword: str('BOOTSTRAP_DRIVER_PASSWORD'),
  },
};
