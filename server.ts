import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import type webpushTypes from 'web-push';
import { GoogleGenAI, Type } from '@google/genai';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof webpushTypes;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT_DIR = (process.env.ISTIJWABI_APP_ROOT || '').trim() || __dirname;
const DATA_ROOT_DIR = (process.env.ISTIJWABI_DATA_DIR || '').trim() || APP_ROOT_DIR;
const EXE_DIR = (process.env.ISTIJWABI_EXE_DIR || '').trim();

if (DATA_ROOT_DIR !== APP_ROOT_DIR) {
  try {
    fs.mkdirSync(DATA_ROOT_DIR, { recursive: true });
  } catch {
    // ignore; individual write sites handle accessibility errors
  }
}

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const ADMIN_SUPERVISOR_EMAIL = 'faresphysique27@gmail.com';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const VAPID_KEYS_FILE = path.resolve(DATA_ROOT_DIR, '.vapid-keys.json');
const SEAL_SECRET_FILE = path.resolve(DATA_ROOT_DIR, '.answer-seal.secret');

let firebaseProjectIdCache: string | null = null;
let firestoreDatabaseIdCache: string | null = null;
function loadFirebaseAppletConfig(): { projectId?: string; firestoreDatabaseId?: string } {
  try {
    const raw = fs.readFileSync(path.resolve(APP_ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
  } catch {
    return {};
  }
}

function getFirebaseProjectId(): string {
  if (firebaseProjectIdCache !== null) return firebaseProjectIdCache;
  firebaseProjectIdCache = (loadFirebaseAppletConfig().projectId || '').trim();
  return firebaseProjectIdCache;
}

function getFirestoreDatabaseId(): string {
  if (firestoreDatabaseIdCache !== null) return firestoreDatabaseIdCache;
  firestoreDatabaseIdCache = (loadFirebaseAppletConfig().firestoreDatabaseId || '(default)').trim() || '(default)';
  return firestoreDatabaseIdCache;
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(FIREBASE_CERTS_URL, {
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase auth certificates');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 300_000;
  cachedGoogleCerts = { certs, expiresAt: now + ttlMs };
  return certs;
}

interface VerifiedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseBearerToken(
  req: express.Request
): Promise<VerifiedFirebaseClaims | null> {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) return null;

  const token = match[1];
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const projectId = getFirebaseProjectId();
    if (!projectId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec - 30 ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    let certs = await getFirebasePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      cachedGoogleCerts = null;
      certs = await getFirebasePublicCerts();
      pem = certs[header.kid];
    }
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signatureValid = verifier.verify(pem, Buffer.from(parts[2], 'base64url'));
    if (!signatureValid) return null;

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const emailVerified = payload.email_verified === true;
    if (!emailVerified || !email) {
      return null;
    }

    return {
      uid: payload.sub,
      email,
      emailVerified,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  return match ? match[1] : null;
}

async function verifyAdminBearerToken(
  req: express.Request
): Promise<VerifiedFirebaseClaims | null> {
  const claims = await verifyFirebaseBearerToken(req);
  if (!claims || claims.email !== ADMIN_SUPERVISOR_EMAIL) {
    return null;
  }
  return claims;
}

async function isApprovedTeacherClaims(
  req: express.Request,
  claims: VerifiedFirebaseClaims
): Promise<boolean> {
  if (claims.email === ADMIN_SUPERVISOR_EMAIL) {
    return true;
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(claims.uid)) {
    return false;
  }
  const token = extractBearerToken(req);
  const projectId = getFirebaseProjectId();
  if (!token || !projectId) {
    return false;
  }
  const databaseId = getFirestoreDatabaseId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/approvedTeachers/${encodeURIComponent(
    claims.uid
  )}`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

let warnedMissingProductionSecrets = false;
function warnMissingProductionSecrets(): void {
  if (!isProduction || warnedMissingProductionSecrets) return;
  warnedMissingProductionSecrets = true;
  const envSeal = (process.env.ANSWER_SEAL_SECRET || '').trim();
  if (envSeal.length < 16) {
    console.warn(
      '[SECURITY WARNING] NODE_ENV=production without ANSWER_SEAL_SECRET (>=16 chars); falling back to local/ephemeral seal key.'
    );
  }
  const envVapidPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envVapidPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (
    !isValidVapidKeyString(envVapidPublic, 60, 200) ||
    !isValidVapidKeyString(envVapidPrivate, 30, 120)
  ) {
    console.warn(
      '[SECURITY WARNING] NODE_ENV=production without VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY; falling back to local/ephemeral VAPID keys.'
    );
  }
}

function normalizeSameOriginTargetUrl(rawUrl: unknown, sessionId: string): string {
  const fallback = sessionId
    ? `/?student_app=1&session=${encodeURIComponent(sessionId)}`
    : '/?student_app=1';
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.length > 300 ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\')
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    if (parsed.origin === 'https://example.invalid') {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

function getConfiguredCorsOrigins(): Set<string> {
  const origins = new Set<string>(['https://localhost', 'capacitor://localhost']);
  const projectId = getFirebaseProjectId();
  if (projectId) {
    origins.add(`https://${projectId}.web.app`);
    origins.add(`https://${projectId}.firebaseapp.com`);
  }
  const envLists = [
    process.env.CORS_ALLOWED_ORIGINS,
    process.env.ALLOWED_ORIGINS,
    process.env.PUBLIC_ORIGIN,
    process.env.APP_URL,
  ];
  for (const rawList of envLists) {
    if (!rawList) continue;
    for (const entry of rawList.split(',')) {
      const candidate = entry.trim();
      if (!candidate) continue;
      try {
        origins.add(new URL(candidate).origin);
      } catch {
        // ignore invalid origin entry
      }
    }
  }
  return origins;
}

function isAllowedCorsOrigin(originHeader: string, req: express.Request): boolean {
  const allowedOrigins = getConfiguredCorsOrigins();
  if (allowedOrigins.has(originHeader)) {
    return true;
  }
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  if (allowedOrigins.has(parsedOrigin.origin)) {
    return true;
  }
  const reqHost = (req.get('host') || '').trim().toLowerCase();
  const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0]?.trim().toLowerCase() || '';
  const originHost = parsedOrigin.host.toLowerCase();
  if (
    (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') &&
    ((reqHost && originHost === reqHost) || (forwardedHost && originHost === forwardedHost))
  ) {
    return true;
  }
  return false;
}

const ALLOWED_PUSH_HOST_PATTERNS = [
  /^fcm\.googleapis\.com$/i,
  /^android\.googleapis\.com$/i,
  /^updates\.push\.services\.mozilla\.com$/i,
  /^updates-autopush\.sandbox\.push\.mozilla\.com$/i,
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/i,
  /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/i,
  /^push\.api\.opera\.com$/i,
];

function isAllowedPushEndpoint(rawEndpoint: unknown): rawEndpoint is string {
  if (typeof rawEndpoint !== 'string') return false;
  const trimmed = rawEndpoint.trim();
  if (trimmed.length < 20 || trimmed.length > 1200) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return false;
    return ALLOWED_PUSH_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname));
  } catch {
    return false;
  }
}

function isValidVapidKeyString(value: unknown, minLen: number, maxLen: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= minLen &&
    value.length <= maxLen &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

function getOrCreateServerVapidKeys(): { publicKey: string; privateKey: string } {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (isValidVapidKeyString(envPublic, 60, 200) && isValidVapidKeyString(envPrivate, 30, 120)) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  try {
    if (fs.existsSync(VAPID_KEYS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_KEYS_FILE, 'utf8')) as {
        publicKey?: string;
        privateKey?: string;
      };
      if (
        isValidVapidKeyString(parsed.publicKey, 60, 200) &&
        isValidVapidKeyString(parsed.privateKey, 30, 120)
      ) {
        return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
      }
    }
  } catch {
    // regenerate below if unreadable
  }

  const generated = webpush.generateVAPIDKeys();
  try {
    fs.writeFileSync(
      VAPID_KEYS_FILE,
      JSON.stringify({ publicKey: generated.publicKey, privateKey: generated.privateKey }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
  } catch {
    // continue even if filesystem is read-only
  }
  return { publicKey: generated.publicKey, privateKey: generated.privateKey };
}

interface ServiceAccountCredentials {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

let cachedFcmToken: { accessToken: string; expiresAtMs: number; projectId: string } | null = null;

function readServiceAccountCredentials(): ServiceAccountCredentials | null {
  try {
    const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
    if (rawJson.startsWith('{')) {
      return JSON.parse(rawJson) as ServiceAccountCredentials;
    }
    const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
    if (credPath && fs.existsSync(credPath)) {
      return JSON.parse(fs.readFileSync(credPath, 'utf8')) as ServiceAccountCredentials;
    }
    const searchDirs = Array.from(new Set([EXE_DIR, DATA_ROOT_DIR, APP_ROOT_DIR].filter(Boolean)));
    for (const dir of searchDirs) {
      for (const candidateName of ['firebase-service-account.json', 'quiz-bat-service-account.json']) {
        const candidatePath = path.resolve(dir, candidateName);
        if (fs.existsSync(candidatePath)) {
          return JSON.parse(fs.readFileSync(candidatePath, 'utf8')) as ServiceAccountCredentials;
        }
      }
    }
  } catch {
    // ignore malformed service account config
  }
  return null;
}

async function getFcmAccessContext(): Promise<{ accessToken: string; projectId: string } | null> {
  const now = Date.now();
  if (cachedFcmToken && cachedFcmToken.expiresAtMs > now + 60_000) {
    return { accessToken: cachedFcmToken.accessToken, projectId: cachedFcmToken.projectId };
  }
  const sa = readServiceAccountCredentials();
  const clientEmail = (sa?.client_email || '').trim();
  const privateKey = (sa?.private_key || '').trim().replace(/\\n/g, '\n');
  const projectId = (sa?.project_id || getFirebaseProjectId() || '').trim();
  if (!clientEmail || !privateKey || !projectId) return null;

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claimB64 = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
    })
  ).toString('base64url');
  const unsigned = `${headerB64}.${claimB64}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(unsigned)
    .sign(privateKey, 'base64url');
  const assertion = `${unsigned}.${signature}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenResp.ok) return null;
  const tokenJson = (await tokenResp.json()) as { access_token?: string; expires_in?: number };
  if (!tokenJson.access_token) return null;
  cachedFcmToken = {
    accessToken: tokenJson.access_token,
    projectId,
    expiresAtMs: now + (Number(tokenJson.expires_in) || 3600) * 1000,
  };
  return { accessToken: cachedFcmToken.accessToken, projectId: cachedFcmToken.projectId };
}

let cachedSealKey: Buffer | null = null;
function getAnswerSealKey(): Buffer {
  if (cachedSealKey) return cachedSealKey;
  const envSecret = (process.env.ANSWER_SEAL_SECRET || '').trim();
  if (envSecret.length >= 16) {
    cachedSealKey = crypto.createHash('sha256').update(envSecret).digest();
    return cachedSealKey;
  }
  try {
    if (fs.existsSync(SEAL_SECRET_FILE)) {
      const hex = fs.readFileSync(SEAL_SECRET_FILE, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedSealKey = Buffer.from(hex, 'hex');
        return cachedSealKey;
      }
    }
  } catch {
    // ignore read error and generate a fresh key
  }
  const freshKey = crypto.randomBytes(32);
  try {
    fs.writeFileSync(SEAL_SECRET_FILE, freshKey.toString('hex'), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // continue in-memory if read-only
  }
  cachedSealKey = freshKey;
  return cachedSealKey;
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

interface SealedSolutionRecord {
  s: string;
  q: number;
  t: string;
  optionsCount?: number;
  correctAnswer?: number;
  pairs?: Array<{ left: string; right: string }>;
  correctTokens?: string[];
  ordered?: boolean;
  classifyItems?: Array<{ text: string; categoryIndex: number }>;
  orderItems?: string[];
  errorIndex?: number;
  correctCorrectionIndex?: number;
}

function encryptSealedSolution(record: SealedSolutionRecord): string {
  const key = getAnswerSealKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${record.s}:${record.q}`, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(record), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSealedSolution(
  token: string,
  sessionId: string,
  questionId: number
): SealedSolutionRecord | null {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const key = getAnswerSealKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ct = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ct.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(`${sessionId}:${questionId}`, 'utf8'));
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decoded) as SealedSolutionRecord;
    if (parsed.s !== sessionId || parsed.q !== questionId) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface RateBucket {
  timestamps: number[];
}

function createRateLimiter(
  maxRequests: number,
  windowMs: number,
  keyExtractor: (req: express.Request) => string
) {
  const buckets = new Map<string, RateBucket>();
  let lastPrune = Date.now();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    if (now - lastPrune > windowMs * 2) {
      for (const [k, b] of buckets.entries()) {
        b.timestamps = b.timestamps.filter((ts) => now - ts < windowMs);
        if (b.timestamps.length === 0) buckets.delete(k);
      }
      lastPrune = now;
    }

    const key = keyExtractor(req);
    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);
    if (bucket.timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'تم تجاوز الحد المسموح من الطلبات مؤقتاً. يرجى الانتظار قليلاً.',
      });
      return;
    }
    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    next();
  };
}

function isAllowedShareShortenHostname(hostname: string, requestHostHeader: string | undefined): boolean {
  const cleanHost = hostname.trim().toLowerCase();
  const reqHostOnly = (requestHostHeader || '').split(':')[0].trim().toLowerCase();
  if (reqHostOnly && cleanHost === reqHostOnly && cleanHost !== 'localhost' && cleanHost !== '127.0.0.1') {
    return true;
  }
  return (
    /^ais-(?:pre|dev)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(cleanHost) ||
    /^[a-z0-9-]+\.(?:[a-z0-9-]+\.)?run\.app$/i.test(cleanHost) ||
    /^[a-z0-9-]+\.web\.app$/i.test(cleanHost) ||
    /^[a-z0-9-]+\.firebaseapp\.com$/i.test(cleanHost)
  );
}

async function startServer() {
  warnMissingProductionSecrets();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin) {
      res.setHeader('Vary', 'Origin');
      if (isAllowedCorsOrigin(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Max-Age', '86400');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'Origin not allowed.' });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const ipRateLimit = (maxRequests: number, windowMs: number) =>
    createRateLimiter(maxRequests, windowMs, (req) => req.ip || 'unknown');

  const SESSION_STATE_TTL_MS = 6 * 60 * 60 * 1000;
  const checkAnswerAttempts = new Map<string, { count: number; updatedAtMs: number }>();
  const sessionLifelineUsage = new Map<
    string,
    { fiftyFifty: number; audience: number; updatedAtMs: number }
  >();
  let lastSessionStatePruneMs = Date.now();
  const pruneSessionSecurityState = (nowMs: number) => {
    if (nowMs - lastSessionStatePruneMs < 15 * 60 * 1000) return;
    lastSessionStatePruneMs = nowMs;
    for (const [k, v] of checkAnswerAttempts.entries()) {
      if (nowMs - v.updatedAtMs > SESSION_STATE_TTL_MS) {
        checkAnswerAttempts.delete(k);
      }
    }
    for (const [k, v] of sessionLifelineUsage.entries()) {
      if (nowMs - v.updatedAtMs > SESSION_STATE_TTL_MS) {
        sessionLifelineUsage.delete(k);
      }
    }
  };

  app.post('/api/riddle', ipRateLimit(15, 60_000), async (req, res) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب Google لتوليد لغز فيزيائي.' });
      return;
    }
    if (!(await isApprovedTeacherClaims(req, user))) {
      res.status(403).json({ error: 'توليد الألغاز متاح للأساتذة المعتمدين فقط.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error: 'مفتاح Gemini API غير مضبوط في إعدادات الخادم (GEMINI_API_KEY).',
      });
      return;
    }

    try {
      const topicsInput = Array.isArray(req.body?.topics)
        ? req.body.topics
            .slice(0, 6)
            .map((t: unknown) => String(t).slice(0, 120))
            .join('، ')
        : '';
      const levelLabel =
        typeof req.body?.levelLabel === 'string' && req.body.levelLabel.trim()
          ? req.body.levelLabel.trim().slice(0, 80)
          : 'السنة الثالثة متوسط';

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = topicsInput
        ? `اكتب لغزاً فيزيائياً ذكياً وممتعاً باللغة العربية الفصحى لطلاب ${levelLabel}، مستوحى من هذه المواضيع أو من الفيزياء العامة: ${topicsInput}. اجعل اللغز واضحاً ومشوقاً وإجابته علمية مختصرة ومفهومة.`
        : `اكتب لغزاً فيزيائياً ذكياً وممتعاً باللغة العربية الفصحى لطلاب ${levelLabel} في الفيزياء. اجعل اللغز واضحاً ومشوقاً وإجابته علمية مختصرة ومفهومة.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'أنت أستاذ فيزياء مبدع تصيغ ألغازاً تعليمية قصيرة ومسلية لطلاب المتوسط باللغة العربية.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              question: {
                type: Type.STRING,
                description: 'نص اللغز الفيزيائي باللغة العربية',
              },
              answer: {
                type: Type.STRING,
                description: 'الإجابة العلمية المختصرة والواضحة للغز باللغة العربية',
              },
            },
          },
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        res.status(502).json({ error: 'لم يتم استلام رد من خدمة الذكاء الاصطناعي.' });
        return;
      }

      const parsed = JSON.parse(text) as { question?: string; riddle?: string; answer?: string };
      const question = parsed.question || parsed.riddle || '';
      const answer = parsed.answer || '';

      if (!question || !answer) {
        res.status(502).json({ error: 'تعذر قراءة صيغة اللغز المولّد.' });
        return;
      }

      res.json({ question, answer });
    } catch (error) {
      console.error('Error generating riddle:', error);
      res.status(500).json({ error: 'تعذر توليد اللغز حالياً. يرجى المحاولة لاحقاً.' });
    }
  });

  app.get('/api/check-share-url', ipRateLimit(25, 60_000), async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const match = rawUrl.match(/^https:\/\/ais-pre-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i);
    if (!match) {
      res.status(400).json({ reachable: false, status: 400, requiresAuth: false });
      return;
    }

    try {
      const response = await fetch(`${rawUrl}/`, {
        method: 'GET',
        headers: {
          Cookie: '__SECURE-aistudio_auth_flow_may_set_cookies=true',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
      });

      if (response.status === 404) {
        res.json({ reachable: false, status: 404, requiresAuth: false });
        return;
      }

      if (response.status === 401 || response.status === 403) {
        res.json({ reachable: true, status: response.status, requiresAuth: true });
        return;
      }

      if (response.status >= 200 && response.status < 300) {
        res.json({ reachable: true, status: response.status, requiresAuth: false });
        return;
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location') || '';
        if (location.includes('accounts.google.com') || location.includes('ServiceLogin')) {
          res.json({ reachable: true, status: response.status, requiresAuth: true });
          return;
        }

        if (location.includes('applet-auth-bridge')) {
          const bridgeUrl = new URL(location, rawUrl).toString();
          const bridgeRes = await fetch(bridgeUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: AbortSignal.timeout(4500),
          });
          const bridgeLocation = bridgeRes.headers.get('location') || '';
          const bridgeNeedsLogin =
            bridgeRes.status === 401 ||
            bridgeRes.status === 403 ||
            bridgeLocation.includes('accounts.google.com') ||
            bridgeLocation.includes('ServiceLogin');

          if (bridgeNeedsLogin) {
            res.json({ reachable: true, status: bridgeRes.status, requiresAuth: true });
            return;
          }

          if (
            bridgeLocation.includes('__aistudio_auth_token=') ||
            (bridgeRes.status >= 200 && bridgeRes.status < 400)
          ) {
            res.json({ reachable: true, status: 200, requiresAuth: false });
            return;
          }
        }

        res.json({ reachable: true, status: response.status, requiresAuth: false });
        return;
      }

      res.json({ reachable: false, status: response.status, requiresAuth: false });
    } catch {
      res.json({ reachable: false, status: 0, requiresAuth: false });
    }
  });

  app.post('/api/shorten-url', ipRateLimit(20, 60_000), async (req, res) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب Google لتقصير الروابط.' });
      return;
    }
    if (!(await isApprovedTeacherClaims(req, user))) {
      res.status(403).json({ error: 'تقصير الروابط متاح للأساتذة المعتمدين فقط.' });
      return;
    }

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'الرابط غير صالح.' });
      return;
    }

    if (
      parsed.protocol !== 'https:' ||
      !isAllowedShareShortenHostname(parsed.hostname, req.get('host')) ||
      (!/\/(?:join|exam|student)\/[a-zA-Z0-9_-]{4,64}\/?$/.test(parsed.pathname) &&
        !parsed.searchParams.get('session') &&
        !parsed.searchParams.get('exam') &&
        !parsed.searchParams.get('code') &&
        !parsed.searchParams.get('room') &&
        parsed.searchParams.get('student_app') !== '1' &&
        parsed.searchParams.get('mode') !== 'teacher')
    ) {
      res.status(400).json({ error: 'يُسمح بتقصير روابط غرف المسابقة والاختبارات والتطبيق المعتمدة فقط.' });
      return;
    }

    const encoded = encodeURIComponent(parsed.toString());

    try {
      const isGdRes = await fetch(`https://is.gd/create.php?format=simple&url=${encoded}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (isGdRes.ok) {
        const shortUrl = (await isGdRes.text()).trim();
        if (shortUrl.startsWith('https://')) {
          res.json({ shortUrl });
          return;
        }
      }
    } catch {
      // try fallback shortener
    }

    try {
      const tinyRes = await fetch(`https://tinyurl.com/api-create.php?url=${encoded}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (tinyRes.ok) {
        const shortUrl = (await tinyRes.text()).trim();
        if (shortUrl.startsWith('https://')) {
          res.json({ shortUrl });
          return;
        }
      }
    } catch {
      // fallback failed
    }

    res.status(502).json({
      error: 'تعذر توليد رابط مختصر تلقائياً في هذه البيئة. يمكنك نسخ الرابط المباشر واستخدامه.',
    });
  });

  app.post('/api/sessions/seal-questions', ipRateLimit(30, 60_000), async (req, res) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب Google لإعداد الأسئلة.' });
      return;
    }
    if (!(await isApprovedTeacherClaims(req, user))) {
      res.status(403).json({ error: 'تشفير أسئلة الجلسات متاح للأساتذة المعتمدين فقط.' });
      return;
    }

    const sessionId =
      typeof req.body?.sessionId === 'string'
        ? req.body.sessionId.trim().toUpperCase()
        : '';
    if (!/^[A-Z0-9_-]{4,64}$/.test(sessionId)) {
      res.status(400).json({ error: 'رمز الجلسة غير صالح.' });
      return;
    }

    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : null;
    if (!rawQuestions || rawQuestions.length === 0 || rawQuestions.length > 200) {
      res.status(400).json({ error: 'عدد أسئلة الجلسة غير صالح (1 إلى 200).' });
      return;
    }

    const sealedQuestions = rawQuestions.map((item: unknown, idx: number) => {
      const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const qId = typeof q.id === 'number' && Number.isFinite(q.id) ? Math.floor(q.id) : idx + 1;
      const qType = typeof q.type === 'string' ? q.type : 'mcq';

      if (qType === 'equation_balance') {
        return q;
      }

      const base: Record<string, unknown> = {
        id: qId,
        type: qType,
        question: typeof q.question === 'string' ? q.question : '',
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: -1,
        isSealed: true,
      };
      if (typeof q.topic === 'string' && q.topic) {
        base.topic = q.topic;
      }

      if (qType === 'matching') {
        const pairs = Array.isArray(q.pairs)
          ? q.pairs
              .filter(
                (p): p is { left: string; right: string } =>
                  Boolean(p && typeof p === 'object' && typeof (p as { left?: unknown }).left === 'string' && typeof (p as { right?: unknown }).right === 'string')
              )
              .slice(0, 12)
          : [];
        base.matchingLeftItems = pairs.map((p) => p.left);
        base.matchingRightPool = cryptoShuffle(pairs.map((p) => p.right));
        base.sealedAnswer = encryptSealedSolution({ s: sessionId, q: qId, t: qType, pairs });
        return base;
      }

      if (qType === 'drag_fill' || qType === 'drag_word') {
        const correctTokens = Array.isArray(q.correctTokens)
          ? q.correctTokens.map((t) => String(t)).slice(0, 20)
          : [];
        const distractorTokens = Array.isArray(q.distractorTokens)
          ? q.distractorTokens.map((t) => String(t)).slice(0, 20)
          : [];
        const ordered = q.ordered !== false;
        if (typeof q.fillTemplate === 'string') base.fillTemplate = q.fillTemplate;
        base.ordered = ordered;
        if (typeof q.ltrTokens === 'boolean') base.ltrTokens = q.ltrTokens;
        base.blankCount = correctTokens.length;
        base.fillTokenPool = cryptoShuffle([...correctTokens, ...distractorTokens]);
        base.sealedAnswer = encryptSealedSolution({
          s: sessionId,
          q: qId,
          t: qType,
          correctTokens,
          ordered,
        });
        return base;
      }

      if (qType === 'classify') {
        const categories = Array.isArray(q.categories)
          ? q.categories.map((c) => String(c)).slice(0, 8)
          : [];
        const classifyItems = Array.isArray(q.classifyItems)
          ? q.classifyItems
              .filter(
                (c): c is { text: string; categoryIndex: number } =>
                  Boolean(
                    c &&
                      typeof c === 'object' &&
                      typeof (c as { text?: unknown }).text === 'string' &&
                      typeof (c as { categoryIndex?: unknown }).categoryIndex === 'number'
                  )
              )
              .slice(0, 20)
          : [];
        base.categories = categories;
        base.classifyPool = cryptoShuffle(classifyItems.map((c) => c.text));
        base.sealedAnswer = encryptSealedSolution({
          s: sessionId,
          q: qId,
          t: qType,
          classifyItems,
        });
        return base;
      }

      if (qType === 'ordering') {
        const orderItems = Array.isArray(q.orderItems)
          ? q.orderItems.map((o) => String(o)).slice(0, 16)
          : [];
        if (typeof q.orderDirectionLabel === 'string') {
          base.orderDirectionLabel = q.orderDirectionLabel;
        }
        base.orderPool = cryptoShuffle([...orderItems]);
        base.sealedAnswer = encryptSealedSolution({
          s: sessionId,
          q: qId,
          t: qType,
          orderItems,
        });
        return base;
      }

      if (qType === 'find_error') {
        const errorSegments = Array.isArray(q.errorSegments)
          ? q.errorSegments.map((s) => String(s)).slice(0, 20)
          : [];
        const correctionOptions = Array.isArray(q.correctionOptions)
          ? q.correctionOptions.map((s) => String(s)).slice(0, 8)
          : [];
        const errorIndex = typeof q.errorIndex === 'number' ? Math.floor(q.errorIndex) : 0;
        const correctCorrectionIndex =
          typeof q.correctCorrectionIndex === 'number' ? Math.floor(q.correctCorrectionIndex) : 0;
        base.errorSegments = errorSegments;
        base.correctionOptions = correctionOptions;
        if (typeof q.ltrTokens === 'boolean') base.ltrTokens = q.ltrTokens;
        base.errorIndex = -1;
        base.correctCorrectionIndex = -1;
        base.sealedAnswer = encryptSealedSolution({
          s: sessionId,
          q: qId,
          t: qType,
          errorIndex,
          correctCorrectionIndex,
        });
        return base;
      }

      // mcq / true_false
      const optionsCount = Array.isArray(q.options) ? q.options.length : 0;
      const correctAnswer =
        typeof q.correctAnswer === 'number' && Number.isFinite(q.correctAnswer)
          ? Math.floor(q.correctAnswer)
          : 0;
      base.sealedAnswer = encryptSealedSolution({
        s: sessionId,
        q: qId,
        t: qType,
        optionsCount,
        correctAnswer,
      });
      return base;
    });

    res.json({ questions: sealedQuestions });
  });

  app.post('/api/sessions/check-answer', ipRateLimit(120, 60_000), async (req, res) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب Google للتحقق من الإجابة.' });
      return;
    }

    const sessionId =
      typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim().toUpperCase() : '';
    const questionId =
      typeof req.body?.questionId === 'number' && Number.isFinite(req.body.questionId)
        ? Math.floor(req.body.questionId)
        : NaN;
    const sealedAnswer =
      typeof req.body?.sealedAnswer === 'string' ? req.body.sealedAnswer.trim() : '';
    const submission =
      req.body?.submission && typeof req.body.submission === 'object'
        ? (req.body.submission as Record<string, unknown>)
        : {};

    if (!/^[A-Z0-9_-]{4,64}$/.test(sessionId) || !Number.isFinite(questionId) || !sealedAnswer) {
      res.status(400).json({ error: 'بيانات التحقق غير مكتملة.' });
      return;
    }

    const record = decryptSealedSolution(sealedAnswer, sessionId, questionId);
    if (!record) {
      res.status(400).json({ error: 'تعذر فك تشفير السؤال لهذه الجلسة.' });
      return;
    }

    const nowMs = Date.now();
    pruneSessionSecurityState(nowMs);
    const attemptKey = `${user.uid}:${sessionId}:${questionId}`;
    const existingAttempt = checkAnswerAttempts.get(attemptKey);
    if (existingAttempt && existingAttempt.count >= 2) {
      res.status(429).json({ error: 'تم استنفاد الحد الأقصى لمحاولات الإجابة على هذا السؤال.' });
      return;
    }
    checkAnswerAttempts.set(attemptKey, {
      count: (existingAttempt?.count ?? 0) + 1,
      updatedAtMs: nowMs,
    });

    if (record.t === 'matching') {
      const pairs = record.pairs || [];
      const selections =
        submission.matchingSelections && typeof submission.matchingSelections === 'object'
          ? (submission.matchingSelections as Record<string, unknown>)
          : {};
      const isCorrect =
        pairs.length > 0 &&
        pairs.every(
          (p) => String(selections[p.left] ?? '').trim() === p.right.trim()
        );
      res.json(isCorrect ? { isCorrect: true, solution: { pairs } } : { isCorrect: false });
      return;
    }

    if (record.t === 'drag_fill' || record.t === 'drag_word') {
      const correctTokens = record.correctTokens || [];
      const placed = Array.isArray(submission.fillSelectedTokens)
        ? submission.fillSelectedTokens.map((t) => String(t).trim())
        : [];
      let isCorrect = false;
      if (record.t === 'drag_word' && record.ordered === false) {
        const expectedSorted = correctTokens.map((t) => t.trim()).sort();
        const placedSorted = [...placed].sort();
        isCorrect =
          expectedSorted.length > 0 &&
          expectedSorted.length === placedSorted.length &&
          expectedSorted.every((val, i) => val === placedSorted[i]);
      } else {
        isCorrect =
          correctTokens.length > 0 &&
          placed.length === correctTokens.length &&
          correctTokens.every((exp, i) => (placed[i] || '') === exp.trim());
      }
      res.json(isCorrect ? { isCorrect: true, solution: { correctTokens } } : { isCorrect: false });
      return;
    }

    if (record.t === 'classify') {
      const classifyItems = record.classifyItems || [];
      const assignments =
        submission.classifyAssignments && typeof submission.classifyAssignments === 'object'
          ? (submission.classifyAssignments as Record<string, unknown>)
          : {};
      const isCorrect =
        classifyItems.length > 0 &&
        classifyItems.every((item) => Number(assignments[item.text]) === item.categoryIndex);
      res.json(isCorrect ? { isCorrect: true, solution: { classifyItems } } : { isCorrect: false });
      return;
    }

    if (record.t === 'ordering') {
      const orderItems = record.orderItems || [];
      const placed = Array.isArray(submission.orderedItems)
        ? submission.orderedItems.map((t) => String(t).trim())
        : [];
      const isCorrect =
        orderItems.length > 0 &&
        placed.length === orderItems.length &&
        orderItems.every((exp, i) => (placed[i] || '') === exp.trim());
      res.json(isCorrect ? { isCorrect: true, solution: { orderItems } } : { isCorrect: false });
      return;
    }

    if (record.t === 'find_error') {
      const selectedErrorIndex =
        typeof submission.selectedErrorIndex === 'number' ? submission.selectedErrorIndex : -1;
      const selectedCorrectionIndex =
        typeof submission.selectedCorrectionIndex === 'number'
          ? submission.selectedCorrectionIndex
          : -1;
      const isCorrect =
        selectedErrorIndex === (record.errorIndex ?? 0) &&
        selectedCorrectionIndex === (record.correctCorrectionIndex ?? 0);
      res.json(
        isCorrect
          ? {
              isCorrect: true,
              solution: {
                errorIndex: record.errorIndex ?? 0,
                correctCorrectionIndex: record.correctCorrectionIndex ?? 0,
              },
            }
          : { isCorrect: false }
      );
      return;
    }

    // mcq / true_false
    const selectedOption =
      typeof submission.selectedOption === 'number' ? submission.selectedOption : -1;
    const isCorrect = selectedOption === (record.correctAnswer ?? -1);
    res.json(
      isCorrect
        ? {
            isCorrect: true,
            solution: {
              correctAnswer: record.correctAnswer ?? 0,
            },
          }
        : { isCorrect: false }
    );
  });

  app.post('/api/sessions/lifeline', ipRateLimit(45, 60_000), async (req, res) => {
    const user = await verifyFirebaseBearerToken(req);
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب Google لاستخدام وسائل المساعدة.' });
      return;
    }

    const sessionId =
      typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim().toUpperCase() : '';
    const questionId =
      typeof req.body?.questionId === 'number' && Number.isFinite(req.body.questionId)
        ? Math.floor(req.body.questionId)
        : NaN;
    const sealedAnswer =
      typeof req.body?.sealedAnswer === 'string' ? req.body.sealedAnswer.trim() : '';
    const lifeline = req.body?.lifeline;

    if (
      !/^[A-Z0-9_-]{4,64}$/.test(sessionId) ||
      !Number.isFinite(questionId) ||
      !sealedAnswer ||
      (lifeline !== 'fifty_fifty' && lifeline !== 'audience')
    ) {
      res.status(400).json({ error: 'بيانات وسيلة المساعدة غير صالحة.' });
      return;
    }

    const record = decryptSealedSolution(sealedAnswer, sessionId, questionId);
    if (!record || typeof record.correctAnswer !== 'number') {
      res.status(400).json({ error: 'وسيلة المساعدة متاحة لأسئلة الاختيار فقط.' });
      return;
    }

    const optionsCount = Math.max(2, Math.min(8, record.optionsCount || 4));
    const correctAnswer = record.correctAnswer;
    if (correctAnswer < 0 || correctAnswer >= optionsCount) {
      res.status(400).json({ error: 'بيانات الخيارات غير صالحة.' });
      return;
    }

    const nowMs = Date.now();
    pruneSessionSecurityState(nowMs);
    const lifelineKey = `${user.uid}:${sessionId}`;
    const usage = sessionLifelineUsage.get(lifelineKey) || {
      fiftyFifty: 0,
      audience: 0,
      updatedAtMs: nowMs,
    };

    if (lifeline === 'fifty_fifty') {
      if (usage.fiftyFifty >= 2) {
        res.status(429).json({ error: 'تم استنفاد الحد الأقصى لمساعدة 50:50 في هذه الجلسة.' });
        return;
      }
      sessionLifelineUsage.set(lifelineKey, {
        ...usage,
        fiftyFifty: usage.fiftyFifty + 1,
        updatedAtMs: nowMs,
      });
      const wrongIndices: number[] = [];
      for (let i = 0; i < optionsCount; i++) {
        if (i !== correctAnswer) wrongIndices.push(i);
      }
      const hiddenOptions = cryptoShuffle(wrongIndices).slice(0, 2);
      res.json({ hiddenOptions });
      return;
    }

    if (usage.audience >= 1) {
      res.status(429).json({ error: 'تم استنفاد مساعدة رأي الجمهور في هذه الجلسة.' });
      return;
    }
    sessionLifelineUsage.set(lifelineKey, {
      ...usage,
      audience: usage.audience + 1,
      updatedAtMs: nowMs,
    });

    const weights = new Array(optionsCount).fill(0) as number[];
    for (let i = 0; i < optionsCount; i++) {
      weights[i] =
        i === correctAnswer
          ? 28 + crypto.randomInt(0, 35)
          : 10 + crypto.randomInt(0, 29);
    }
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    const audienceVotes = weights.map((w) => Math.floor((w * 100) / totalWeight));
    const remainder = 100 - audienceVotes.reduce((sum, v) => sum + v, 0);
    const rankedIndices = weights
      .map((w, idx) => ({ idx, frac: (w * 100) % totalWeight }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < remainder; i++) {
      audienceVotes[rankedIndices[i % rankedIndices.length].idx] += 1;
    }
    res.json({ audienceVotes });
  });

  app.get('/api/push/public-key', ipRateLimit(60, 60_000), (_req, res) => {
    const keys = getOrCreateServerVapidKeys();
    res.json({
      publicKey: keys.publicKey || null,
    });
  });

  app.post('/api/push/ensure-config', ipRateLimit(20, 60_000), async (req, res) => {
    const admin = await verifyAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ error: 'غير مصرح بتنفيذ هذه العملية.' });
      return;
    }
    const keys = getOrCreateServerVapidKeys();
    res.json({
      publicKey: keys.publicKey,
    });
  });

  app.get('/api/push/fcm-status', ipRateLimit(30, 60_000), async (req, res) => {
    const admin = await verifyAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ error: 'غير مصرح بتنفيذ هذه العملية.' });
      return;
    }
    const sa = readServiceAccountCredentials();
    const configured = Boolean(sa?.client_email && sa?.private_key);
    res.json({
      configured,
      projectId: sa?.project_id || getFirebaseProjectId() || 'quiz-bat',
      clientEmail: sa?.client_email || null,
    });
  });

  app.post('/api/push/configure-fcm', ipRateLimit(10, 60_000), async (req, res) => {
    const admin = await verifyAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ error: 'غير مصرح بتنفيذ هذه العملية.' });
      return;
    }

    let parsedSa: Record<string, unknown> | null = null;
    try {
      const rawInput = req.body?.serviceAccountJson;
      if (typeof rawInput === 'string' && rawInput.trim()) {
        parsedSa = JSON.parse(rawInput.trim()) as Record<string, unknown>;
      } else if (rawInput && typeof rawInput === 'object') {
        parsedSa = rawInput as Record<string, unknown>;
      }
    } catch {
      res.status(400).json({ error: 'صيغة ملف JSON غير صالحة.' });
      return;
    }

    if (!parsedSa || parsedSa.type !== 'service_account') {
      res.status(400).json({
        error: 'يجب اختيار ملف مفتاح حساب الخدمة (service_account) المُنزّل من Firebase Console.',
      });
      return;
    }

    const clientEmail = String(parsedSa.client_email || '').trim();
    const privateKey = String(parsedSa.private_key || '').trim().replace(/\\n/g, '\n');
    const saProjectId = String(parsedSa.project_id || '').trim();
    const expectedProjectId = getFirebaseProjectId();

    if (!clientEmail || !privateKey.includes('BEGIN PRIVATE KEY') || !saProjectId) {
      res.status(400).json({ error: 'ملف حساب الخدمة ناقص أو لا يحتوي على private_key صالح.' });
      return;
    }

    if (expectedProjectId && saProjectId !== expectedProjectId) {
      res.status(400).json({
        error: `هذا المفتاح خاص بالمشروع "${saProjectId}" وليس المشروع الحالي "${expectedProjectId}".`,
      });
      return;
    }

    fs.mkdirSync(DATA_ROOT_DIR, { recursive: true });
    const targetPath = path.resolve(DATA_ROOT_DIR, 'firebase-service-account.json');
    try {
      fs.writeFileSync(
        targetPath,
        JSON.stringify({ ...parsedSa, private_key: privateKey }, null, 2),
        { encoding: 'utf8', mode: 0o600 }
      );
      cachedFcmToken = null;
      const fcmCtx = await getFcmAccessContext();
      if (!fcmCtx) {
        res.status(400).json({ error: 'تعذر توليد رمز OAuth من المفتاح المرفوع، تحقق من صحته.' });
        return;
      }

      // Dry-run FCM v1 API check to confirm Firebase Cloud Messaging API is enabled
      const dryRunResp = await fetch(
        `https://fcm.googleapis.com/v1/projects/${fcmCtx.projectId}/messages:send`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${fcmCtx.accessToken}`,
          },
          body: JSON.stringify({
            validate_only: true,
            message: {
              topic: 'healthcheck',
              notification: { title: 'Test', body: 'Test' },
            },
          }),
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!dryRunResp.ok) {
        const errBody = await dryRunResp.text().catch(() => '');
        if (errBody.includes('SERVICE_DISABLED') || errBody.includes('fcm.googleapis.com')) {
          res.status(400).json({
            error: `تم حفظ المفتاح، لكن واجهة Firebase Cloud Messaging API معطّلة في مشروع ${fcmCtx.projectId}. فعّلها من الرابط ثم أعد المحاولة.`,
            enableUrl: `https://console.developers.google.com/apis/api/fcm.googleapis.com/overview?project=${fcmCtx.projectId}`,
          });
          return;
        }
      }

      res.json({
        ok: true,
        projectId: fcmCtx.projectId,
        clientEmail,
      });
    } catch (err) {
      console.error('[push/configure-fcm] Error:', err);
      res.status(500).json({ error: 'تعذر حفظ أو تفعيل مفتاح FCM على الخادم.' });
    }
  });

  app.post('/api/push/send', ipRateLimit(20, 60_000), async (req, res) => {
    const admin = await verifyAdminBearerToken(req);
    if (!admin) {
      res.status(403).json({ error: 'غير مصرح بإرسال إشعارات الدفع.' });
      return;
    }

    const keys = getOrCreateServerVapidKeys();
    const vapidPublicKey = keys.publicKey;
    const vapidPrivateKey = keys.privateKey;

    if (!vapidPublicKey || !vapidPrivateKey) {
      res.status(400).json({ error: 'مفاتيح VAPID غير مكتملة لإرسال الإشعارات.' });
      return;
    }

    const rawSubscriptions = Array.isArray(req.body?.subscriptions)
      ? req.body.subscriptions.slice(0, 1000)
      : [];
    const rawFcmTokens = Array.isArray(req.body?.fcmTokens)
      ? req.body.fcmTokens.slice(0, 1000)
      : [];

    const sessionId =
      typeof req.body?.sessionId === 'string'
        ? req.body.sessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
        : '';
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140)
        : 'غرفة تحدٍّ مباشر مفتوحة الآن!';
    const body =
      typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim().slice(0, 260)
        : 'اضغط هنا للدخول مباشرة إلى غرفة التحدي.';
    const safeUrl = normalizeSameOriginTargetUrl(req.body?.url, sessionId);

    const validSubs = rawSubscriptions.filter(
      (item: unknown): item is { uid: string; endpoint: string; p256dh: string; auth: string } => {
        if (!item || typeof item !== 'object') return false;
        const sub = item as Record<string, unknown>;
        return (
          typeof sub.uid === 'string' &&
          sub.uid.length >= 1 &&
          sub.uid.length <= 128 &&
          isAllowedPushEndpoint(sub.endpoint) &&
          typeof sub.p256dh === 'string' &&
          sub.p256dh.length >= 10 &&
          sub.p256dh.length <= 300 &&
          typeof sub.auth === 'string' &&
          sub.auth.length >= 8 &&
          sub.auth.length <= 150
        );
      }
    );

    const validFcmTokens = rawFcmTokens.filter(
      (item: unknown): item is { uid: string; token: string } => {
        if (!item || typeof item !== 'object') return false;
        const entry = item as Record<string, unknown>;
        return (
          typeof entry.uid === 'string' &&
          entry.uid.length >= 1 &&
          entry.uid.length <= 128 &&
          typeof entry.token === 'string' &&
          entry.token.length >= 20 &&
          entry.token.length <= 512 &&
          /^[a-zA-Z0-9_:-]+$/.test(entry.token)
        );
      }
    );

    if (validSubs.length === 0 && validFcmTokens.length === 0) {
      res.json({ sent: 0, failed: 0, expiredUserIds: [] });
      return;
    }

    const subject = (process.env.VAPID_SUBJECT || `mailto:${ADMIN_SUPERVISOR_EMAIL}`).trim();
    const payloadString = JSON.stringify({
      title,
      body,
      sessionId,
      url: safeUrl,
      tag: sessionId ? `challenge-${sessionId}` : 'challenge-invite',
    });

    let sent = 0;
    let failed = 0;
    let fcmConfigMissing = false;
    const fcmTargets = validFcmTokens.length;
    const expiredUserIds: string[] = [];

    const CHUNK_SIZE = 25;
    for (let i = 0; i < validSubs.length; i += CHUNK_SIZE) {
      const chunk = validSubs.slice(i, i + CHUNK_SIZE);
      const results = await Promise.allSettled(
        chunk.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth,
                },
              },
              payloadString,
              {
                TTL: 3600,
                urgency: 'high',
                vapidDetails: {
                  subject,
                  publicKey: vapidPublicKey,
                  privateKey: vapidPrivateKey,
                },
              }
            );
            sent += 1;
          } catch (err: unknown) {
            const statusCode =
              err && typeof err === 'object' && 'statusCode' in err
                ? Number((err as { statusCode?: number }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              expiredUserIds.push(sub.uid);
            } else {
              failed += 1;
            }
          }
        })
      );
      void results;
    }

    if (validFcmTokens.length > 0) {
      const fcmCtx = await getFcmAccessContext().catch(() => null);
      if (!fcmCtx) {
        fcmConfigMissing = true;
        failed += validFcmTokens.length;
        console.warn(
          '[push/send] Android FCM push skipped: set FIREBASE_SERVICE_ACCOUNT_JSON, GOOGLE_APPLICATION_CREDENTIALS, or place firebase-service-account.json in the project root.'
        );
      } else {
        const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${fcmCtx.projectId}/messages:send`;
        for (let i = 0; i < validFcmTokens.length; i += CHUNK_SIZE) {
          const chunk = validFcmTokens.slice(i, i + CHUNK_SIZE);
          const fcmResults = await Promise.allSettled(
            chunk.map(async (entry) => {
              try {
                const resp = await fetch(fcmEndpoint, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${fcmCtx.accessToken}`,
                  },
                  body: JSON.stringify({
                    message: {
                      token: entry.token,
                      notification: {
                        title,
                        body,
                      },
                      data: {
                        sessionId,
                        url: safeUrl,
                      },
                      android: {
                        priority: 'HIGH',
                        notification: {
                          channel_id: 'challenge_invites',
                          sound: 'default',
                        },
                      },
                    },
                  }),
                  signal: AbortSignal.timeout(8000),
                });
                if (resp.ok) {
                  sent += 1;
                } else {
                  const errText = await resp.text().catch(() => '');
                  if (errText.includes('UNREGISTERED') || resp.status === 404) {
                    expiredUserIds.push(entry.uid);
                  } else {
                    console.warn('[push/send] FCM delivery error:', resp.status, errText);
                    failed += 1;
                  }
                }
              } catch {
                failed += 1;
              }
            })
          );
          void fcmResults;
        }
      }
    }

    res.json({
      sent,
      failed,
      fcmConfigMissing,
      fcmTargets,
      expiredUserIds: Array.from(new Set(expiredUserIds)),
    });
  });

  const APP_RELEASES_DIR = path.resolve(DATA_ROOT_DIR, 'uploads', 'app-releases');
  const APP_RELEASE_META_FILE = path.resolve(APP_RELEASES_DIR, 'latest.json');
  const BUILTIN_APK_PATH = path.resolve(
    APP_ROOT_DIR,
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    'debug',
    'app-debug.apk'
  );

  interface StoredReleaseMeta {
    fileName: string;
    originalName: string;
    sizeBytes: number;
    versionName: string;
    notes?: string;
    uploadedAtMs: number;
    uploadedByEmail?: string;
  }

  const resolveActiveAppRelease = () => {
    try {
      if (fs.existsSync(APP_RELEASE_META_FILE)) {
        const parsed = JSON.parse(
          fs.readFileSync(APP_RELEASE_META_FILE, 'utf8')
        ) as StoredReleaseMeta;
        const safeBase = path.basename(parsed.fileName || '');
        if (safeBase) {
          const candidatePath = path.resolve(APP_RELEASES_DIR, safeBase);
          if (
            candidatePath.startsWith(APP_RELEASES_DIR) &&
            fs.existsSync(candidatePath)
          ) {
            const stat = fs.statSync(candidatePath);
            return {
              available: true,
              source: 'uploaded' as const,
              filePath: candidatePath,
              fileName: parsed.originalName || safeBase,
              sizeBytes: stat.size,
              versionName: parsed.versionName || '1.0.0',
              notes: parsed.notes || '',
              uploadedAtMs: parsed.uploadedAtMs || Math.floor(stat.mtimeMs),
              downloadPath: '/api/app-release/download',
            };
          }
        }
      }
    } catch {
      // fall back to built-in APK if metadata is corrupt
    }

    try {
      if (fs.existsSync(BUILTIN_APK_PATH)) {
        const stat = fs.statSync(BUILTIN_APK_PATH);
        return {
          available: true,
          source: 'builtin' as const,
          filePath: BUILTIN_APK_PATH,
          fileName: 'tahaddi-al-fizya.apk',
          sizeBytes: stat.size,
          versionName: '1.0.0',
          notes: 'نسخة تطبيق تحدي الفيزياء المدمجة (Android APK)',
          uploadedAtMs: Math.floor(stat.mtimeMs),
          downloadPath: '/api/app-release/download',
        };
      }
    } catch {
      // ignore fs errors
    }

    return {
      available: false,
      source: 'none' as const,
      filePath: '',
      fileName: 'tahaddi-al-fizya.apk',
      sizeBytes: 0,
      versionName: '',
      notes: '',
      uploadedAtMs: 0,
      downloadPath: '/api/app-release/download',
    };
  };

  app.get('/api/app-release/info', ipRateLimit(60, 60_000), (_req, res) => {
    const info = resolveActiveAppRelease();
    res.json({
      available: info.available,
      source: info.source,
      fileName: info.fileName,
      sizeBytes: info.sizeBytes,
      versionName: info.versionName,
      notes: info.notes,
      uploadedAtMs: info.uploadedAtMs,
      downloadPath: info.downloadPath,
    });
  });

  const handleDownloadApk = (_req: express.Request, res: express.Response) => {
    const info = resolveActiveAppRelease();
    if (!info.available || !info.filePath) {
      res.status(404).json({
        error: 'لم يتم رفع أو تجهيز ملف التطبيق (APK) بعد.',
      });
      return;
    }
    const downloadName = info.fileName.toLowerCase().endsWith('.apk')
      ? info.fileName.replace(/["\\\r\n]/g, '')
      : 'tahaddi-al-fizya.apk';
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(downloadName)}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(info.filePath);
  };

  app.get('/api/app-release/download', ipRateLimit(40, 60_000), handleDownloadApk);
  app.get('/download-apk', ipRateLimit(40, 60_000), handleDownloadApk);

  app.post(
    '/api/app-release/upload',
    ipRateLimit(10, 60_000),
    express.raw({
      type: ['application/octet-stream', 'application/vnd.android.package-archive'],
      limit: '120mb',
    }),
    async (req, res) => {
      const claims = await verifyFirebaseBearerToken(req);
      if (!claims || !(await isApprovedTeacherClaims(req, claims))) {
        res.status(403).json({ error: 'غير مصرح برفع ملف التطبيق. يرجى تسجيل الدخول بحساب المشرف.' });
        return;
      }

      const bodyBuffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!bodyBuffer || bodyBuffer.length < 1024) {
        res.status(400).json({ error: 'ملف التطبيق المرفوع فارغ أو غير مكتمل.' });
        return;
      }

      // APK is a ZIP archive starting with 'PK\x03\x04'
      const hasZipMagic = bodyBuffer[0] === 0x50 && bodyBuffer[1] === 0x4b;
      if (!hasZipMagic) {
        res.status(400).json({ error: 'الملف المرفوع ليس حزمة APK/ZIP صالحة.' });
        return;
      }

      const rawOriginal =
        typeof req.query.fileName === 'string' ? req.query.fileName.trim() : 'tahaddi-al-fizya.apk';
      const cleanOriginal =
        rawOriginal.replace(/[^a-zA-Z0-9._\-\u0600-\u06FF ]/g, '').trim().slice(0, 80) ||
        'tahaddi-al-fizya.apk';
      if (!cleanOriginal.toLowerCase().endsWith('.apk') && !cleanOriginal.toLowerCase().endsWith('.zip')) {
        res.status(400).json({ error: 'يرجى اختيار ملف بصيغة .apk فقط.' });
        return;
      }

      const versionName =
        typeof req.query.version === 'string' && req.query.version.trim()
          ? req.query.version.trim().slice(0, 32)
          : '1.0.0';
      const notes =
        typeof req.query.notes === 'string' && req.query.notes.trim()
          ? req.query.notes.trim().slice(0, 300)
          : '';

      try {
        fs.mkdirSync(APP_RELEASES_DIR, { recursive: true });
        for (const existingEntry of fs.readdirSync(APP_RELEASES_DIR)) {
          if (existingEntry.endsWith('.apk') || existingEntry.endsWith('.zip')) {
            try {
              fs.unlinkSync(path.join(APP_RELEASES_DIR, existingEntry));
            } catch {
              // ignore old file cleanup errors
            }
          }
        }

        const storedFileName = `tahaddi-al-fizya-${Date.now()}.apk`;
        const targetFilePath = path.join(APP_RELEASES_DIR, storedFileName);
        fs.writeFileSync(targetFilePath, bodyBuffer);

        const meta: StoredReleaseMeta = {
          fileName: storedFileName,
          originalName: cleanOriginal,
          sizeBytes: bodyBuffer.length,
          versionName,
          notes,
          uploadedAtMs: Date.now(),
          uploadedByEmail: claims.email,
        };
        fs.writeFileSync(APP_RELEASE_META_FILE, JSON.stringify(meta, null, 2), 'utf8');

        res.json({
          ok: true,
          release: {
            available: true,
            source: 'uploaded',
            fileName: meta.originalName,
            sizeBytes: meta.sizeBytes,
            versionName: meta.versionName,
            notes: meta.notes,
            uploadedAtMs: meta.uploadedAtMs,
            downloadPath: '/api/app-release/download',
          },
        });
      } catch (err) {
        console.error('[app-release/upload] Error:', err);
        res.status(500).json({ error: 'تعذر حفظ ملف التطبيق على الخادم.' });
      }
    }
  );

  app.delete('/api/app-release', ipRateLimit(15, 60_000), async (req, res) => {
    const claims = await verifyFirebaseBearerToken(req);
    if (!claims || !(await isApprovedTeacherClaims(req, claims))) {
      res.status(403).json({ error: 'غير مصرح بحذف نسخة التطبيق.' });
      return;
    }

    try {
      if (fs.existsSync(APP_RELEASES_DIR)) {
        for (const entry of fs.readdirSync(APP_RELEASES_DIR)) {
          if (entry.endsWith('.apk') || entry.endsWith('.zip') || entry === 'latest.json') {
            try {
              fs.unlinkSync(path.join(APP_RELEASES_DIR, entry));
            } catch {
              // ignore
            }
          }
        }
      }
      const next = resolveActiveAppRelease();
      res.json({
        ok: true,
        release: {
          available: next.available,
          source: next.source,
          fileName: next.fileName,
          sizeBytes: next.sizeBytes,
          versionName: next.versionName,
          notes: next.notes,
          uploadedAtMs: next.uploadedAtMs,
          downloadPath: next.downloadPath,
        },
      });
    } catch {
      res.status(500).json({ error: 'تعذر إزالة النسخة المرفوعة.' });
    }
  });

  app.get('/api/time', ipRateLimit(120, 60_000), (_req, res) => {
    res.status(200).json({ serverNowMs: Date.now() });
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        cors: false,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(APP_ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      console.error('Unhandled Express error:', err);
      if (res.headersSent) {
        next(err);
        return;
      }
      res.status(500).json({ error: 'حدث خطأ مؤقت في الخادم.' });
    }
  );

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 120_000;
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
