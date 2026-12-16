import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

type AccountKey = 'elman' | 'admin' | 'panel_user' | 'customer';
type UserRole = 'admin' | 'customer';

interface StoredCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StoredAdminUser {
  usernameKey: string;
  username: string;
  displayName: string;
  email?: string;
  roleLabel?: string;
  active: boolean;
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredCustomer {
  email: string;
  displayName: string;
  phone?: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface CredentialStore {
  sessionSigningSecret?: string;
  elman?: StoredCredential;
  admin?: StoredCredential;
  adminUsers?: Record<string, StoredAdminUser>;
  customers?: Record<string, StoredCustomer>;
}

interface SessionPayload {
  jti: string;
  role: UserRole;
  account: AccountKey;
  email: string;
  displayName: string;
  username?: string;
  phone?: string;
  iat: number;
  exp: number;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const AUTH_STORE_PATH = path.resolve(process.cwd(), '.auth-store.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 15;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const USERNAME_REGEX = /^[\p{L}\p{N}._ -]{2,40}$/u;
const RESERVED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FIREBASE_PROJECT_ID = 'empyrean-interchange-h6pck';
const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const SESSION_COOKIE_NAME = 'ofis_anbari_sid';

function resolveSigningKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  try {
    if (fs.existsSync(AUTH_STORE_PATH)) {
      const raw = fs.readFileSync(AUTH_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as CredentialStore;
      if (
        parsed &&
        typeof parsed.sessionSigningSecret === 'string' &&
        parsed.sessionSigningSecret.length >= 32
      ) {
        return crypto.createHash('sha256').update(parsed.sessionSigningSecret).digest();
      }
    }
  } catch {
    // Will generate and persist a fresh secret below
  }
  const generatedSecret = crypto.randomBytes(32).toString('hex');
  try {
    const existing = fs.existsSync(AUTH_STORE_PATH)
      ? (JSON.parse(fs.readFileSync(AUTH_STORE_PATH, 'utf8')) as CredentialStore)
      : {};
    const nextStore: CredentialStore = {
      ...(existing && typeof existing === 'object' ? existing : {}),
      sessionSigningSecret: generatedSecret,
    };
    fs.writeFileSync(AUTH_STORE_PATH, JSON.stringify(nextStore, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Non-fatal fallback in read-only environments
  }
  return crypto.createHash('sha256').update(generatedSecret).digest();
}

const SIGNING_KEY = resolveSigningKey();

const revokedTokens = new Map<string, number>();
const attemptTracker = new Map<string, { count: number; resetAt: number }>();
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

const ADMIN_ACCOUNTS: Record<
  'elman' | 'admin',
  {
    account: 'elman' | 'admin';
    username: string;
    email: string;
    displayName: string;
    roleLabel: string;
    envVar: 'ELMAN_ACCESS_CODE' | 'ADMIN_ACCESS_CODE';
    aliases: string[];
  }
> = {
  elman: {
    account: 'elman',
    username: 'Elman',
    email: 'elman.axundov.2021@gmail.com',
    displayName: 'Elman',
    roleLabel: 'Mağaza Sahibi',
    envVar: 'ELMAN_ACCESS_CODE',
    aliases: ['elman', 'elman axundov', 'elman.axundov.2021@gmail.com'],
  },
  admin: {
    account: 'admin',
    username: 'Sabir',
    email: 'sabirismayil01@gmail.com',
    displayName: 'Sabir (Baş Admin)',
    roleLabel: 'Baş Admin',
    envVar: 'ADMIN_ACCESS_CODE',
    aliases: ['admin', 'sabir', 'sabirismayil01@gmail.com'],
  },
};

function resolveAdminAccount(identifier: string): 'elman' | 'admin' | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;
  if (ADMIN_ACCOUNTS.elman.aliases.includes(normalized)) return 'elman';
  if (ADMIN_ACCOUNTS.admin.aliases.includes(normalized)) return 'admin';
  return null;
}

function isReservedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized === ADMIN_ACCOUNTS.elman.email.toLowerCase() ||
    normalized === ADMIN_ACCOUNTS.admin.email.toLowerCase()
  );
}

function readCredentialStore(): CredentialStore {
  try {
    if (!fs.existsSync(AUTH_STORE_PATH)) {
      return {};
    }
    const raw = fs.readFileSync(AUTH_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as CredentialStore;
  } catch {
    return {};
  }
}

function writeCredentialStore(store: CredentialStore): void {
  const serialized = JSON.stringify(store, null, 2);
  fs.writeFileSync(AUTH_STORE_PATH, serialized, { encoding: 'utf8', mode: 0o600 });
}

function hashSecret(secret: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash };
}

function hashPasscode(passcode: string): StoredCredential {
  const { salt, hash } = hashSecret(passcode);
  return {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyStoredSecret(secret: string, salt: string, hash: string): boolean {
  if (!salt || !hash) return false;
  try {
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getAccountAuthStatus(account: 'elman' | 'admin'): {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  updatedAt?: string;
} {
  const envName = ADMIN_ACCOUNTS[account].envVar;
  const envVal = process.env[envName]?.trim();
  if (envVal && envVal.length > 0) {
    return { configured: true, source: 'env' };
  }
  const store = readCredentialStore();
  const stored = store[account];
  if (stored?.hash && stored?.salt) {
    return { configured: true, source: 'claimed', updatedAt: stored.updatedAt };
  }
  return { configured: false, source: 'unconfigured' };
}

function verifyAdminPasscode(account: 'elman' | 'admin', passcode: string): boolean {
  const envName = ADMIN_ACCOUNTS[account].envVar;
  const envVal = process.env[envName]?.trim();
  if (envVal && envVal.length > 0) {
    return timingSafeCompareStrings(passcode, envVal);
  }
  const store = readCredentialStore();
  const stored = store[account];
  if (!stored) return false;
  return verifyStoredSecret(passcode, stored.salt, stored.hash);
}

function sanitizeAdminUser(user: StoredAdminUser) {
  return {
    usernameKey: user.usernameKey,
    username: user.username,
    displayName: user.displayName,
    ...(user.email ? { email: user.email } : {}),
    ...(user.roleLabel ? { roleLabel: user.roleLabel } : {}),
    active: user.active !== false,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function getBuiltInAccountSummary(
  account: 'elman' | 'admin',
  callerAccount: AccountKey
) {
  const meta = ADMIN_ACCOUNTS[account];
  const status = getAccountAuthStatus(account);
  const canManagePassword =
    status.source !== 'env' &&
    (account === 'elman' || callerAccount === 'admin');
  return {
    key: account,
    username: meta.username,
    displayName: meta.displayName,
    email: meta.email,
    roleLabel: meta.roleLabel,
    configured: status.configured,
    source: status.source,
    updatedAt: status.updatedAt,
    canManagePassword,
  };
}

function signSessionToken(data: {
  role: UserRole;
  account: AccountKey;
  email: string;
  displayName: string;
  username?: string;
  phone?: string;
}): { token: string; payload: SessionPayload } {
  const now = Date.now();
  const payload: SessionPayload = {
    jti: crypto.randomUUID(),
    role: data.role,
    account: data.account,
    email: data.email,
    displayName: data.displayName,
    ...(data.username ? { username: data.username } : {}),
    ...(data.phone ? { phone: data.phone } : {}),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(body).digest('base64url');
  return { token: `${body}.${sig}`, payload };
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_KEY)
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.jti !== 'string' ||
      (parsed.role !== 'admin' && parsed.role !== 'customer') ||
      (parsed.account !== 'elman' &&
        parsed.account !== 'admin' &&
        parsed.account !== 'panel_user' &&
        parsed.account !== 'customer') ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    const now = Date.now();
    if (parsed.exp <= now) return null;
    const revokedExp = revokedTokens.get(parsed.jti);
    if (typeof revokedExp === 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const response = await fetch(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Google certs fetch failed with status ${response.status}`);
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
} | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: unknown; kid?: unknown };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const certs = await fetchGoogleSecureTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) {
      return null;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(certPem, signature)) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: unknown;
      iss?: unknown;
      sub?: unknown;
      exp?: unknown;
      iat?: unknown;
      auth_time?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300 ||
      typeof payload.auth_time !== 'number' ||
      payload.auth_time > nowSec + 300 ||
      typeof payload.email !== 'string' ||
      payload.email_verified !== true
    ) {
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email.trim().toLowerCase(),
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

function cleanupExpiredMaps(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) revokedTokens.delete(jti);
  }
  for (const [key, entry] of attemptTracker.entries()) {
    if (entry.resetAt <= now) attemptTracker.delete(key);
  }
}

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  cleanupExpiredMaps();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const current = attemptTracker.get(ip);
  const now = Date.now();
  if (current && current.resetAt > now && current.count >= MAX_ATTEMPTS) {
    res.status(429).json({
      error: 'Çox sayda uğursuz cəhd. Zəhmət olmasa bir neçə dəqiqə sonra yenidən cəhd edin.',
    });
    return;
  }
  next();
}

function recordFailedAttempt(req: Request): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const current = attemptTracker.get(ip);
  if (!current || current.resetAt <= now) {
    attemptTracker.set(ip, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
  } else {
    current.count += 1;
  }
}

function clearAttempts(req: Request): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  attemptTracker.delete(ip);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header || typeof header !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key || RESERVED_OBJECT_KEYS.has(key)) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function extractSessionToken(req: Request): { token: string | null; viaCookie: boolean } {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim().length > 0) {
    return { token: cookieToken.trim(), viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string') {
    if (xfProto.split(',')[0].trim().toLowerCase() === 'https') return true;
  }
  const origin = req.headers.origin || req.headers.referer;
  if (typeof origin === 'string' && origin.toLowerCase().startsWith('https://')) {
    return true;
  }
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req) || IS_PRODUCTION) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req) || IS_PRODUCTION) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function isSameOriginMutation(req: Request): boolean {
  const host = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  const origin = req.get('origin');
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  const referer = req.get('referer');
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAdminManagerSession(req: Request, res: Response): SessionPayload | null {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sessiya tapılmadı.' });
    return null;
  }
  if (viaCookie && req.method !== 'GET' && req.method !== 'HEAD' && !isSameOriginMutation(req)) {
    res.status(403).json({ error: 'Təhlükəsizlik yoxlaması uğursuz oldu.' });
    return null;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sessiyanın müddəti bitib və ya etibarsızdır.' });
    return null;
  }
  if (
    payload.role !== 'admin' ||
    (payload.account !== 'admin' && payload.account !== 'elman')
  ) {
    res.status(403).json({
      error: 'İstifadəçiləri idarə etmək üçün mağaza sahibi icazəsi tələb olunur.',
    });
    return null;
  }
  return payload;
}

function formatUserResponse(payload: SessionPayload) {
  return {
    role: payload.role,
    account: payload.account,
    email: payload.email,
    displayName: payload.displayName,
    ...(payload.username ? { username: payload.username } : {}),
    ...(payload.phone ? { phone: payload.phone } : {}),
    canManageUsers:
      payload.role === 'admin' &&
      (payload.account === 'admin' || payload.account === 'elman'),
    exp: payload.exp,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const elmanStatus = getAccountAuthStatus('elman');
    const adminStatus = getAccountAuthStatus('admin');
    const store = readCredentialStore();
    const customUserCount = Object.keys(store.adminUsers || {}).length;
    res.json({
      elmanConfigured: elmanStatus.configured,
      elmanSource: elmanStatus.source,
      adminConfigured: adminStatus.configured,
      adminSource: adminStatus.source,
      customUserCount,
    });
  });

  app.post('/api/auth/setup', checkRateLimit, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawIdentifier =
      typeof body?.identifier === 'string' ? body.identifier : 'elman';
    const rawPasscode = typeof body?.passcode === 'string' ? body.passcode : '';

    const account = resolveAdminAccount(rawIdentifier);
    if (!account) {
      res.status(400).json({
        error: 'Etibarlı hesab adı daxil edin.',
      });
      return;
    }

    const passcode = rawPasscode.trim();
    if (passcode.length < 6 || passcode.length > 64) {
      res.status(400).json({
        error: 'Giriş kodu minimum 6 simvol olmalıdır.',
      });
      return;
    }

    const status = getAccountAuthStatus(account);
    if (status.configured) {
      res.status(409).json({
        error: 'Bu hesab üçün giriş kodu artıq təyin edilib.',
      });
      return;
    }

    const store = readCredentialStore();
    store[account] = hashPasscode(passcode);
    writeCredentialStore(store);

    clearAttempts(req);
    const meta = ADMIN_ACCOUNTS[account];
    const { token, payload } = signSessionToken({
      role: 'admin',
      account,
      email: meta.email,
      displayName: meta.displayName,
      username: meta.username,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: formatUserResponse(payload),
    });
  });

  app.post(
    '/api/auth/firebase-session',
    checkRateLimit,
    async (req: Request, res: Response) => {
      const body = req.body as Record<string, unknown> | undefined;
      const bodyToken =
        typeof body?.idToken === 'string' ? body.idToken.trim() : '';
      const idToken = bodyToken || extractBearerToken(req) || '';

      if (!idToken) {
        res.status(400).json({ error: 'Firebase sessiya tokeni tələb olunur.' });
        return;
      }

      const verified = await verifyFirebaseIdToken(idToken);
      if (!verified) {
        recordFailedAttempt(req);
        res.status(401).json({ error: 'Google sessiyası təsdiqlənmədi.' });
        return;
      }

      const account =
        verified.email === ADMIN_ACCOUNTS.admin.email.toLowerCase()
          ? 'admin'
          : verified.email === ADMIN_ACCOUNTS.elman.email.toLowerCase()
          ? 'elman'
          : null;

      if (!account) {
        res.status(403).json({
          error: 'Bu Google hesabının panel istifadəçilərini idarə etmək icazəsi yoxdur.',
        });
        return;
      }

      clearAttempts(req);
      const meta = ADMIN_ACCOUNTS[account];
      const { token, payload } = signSessionToken({
        role: 'admin',
        account,
        email: meta.email,
        displayName: meta.displayName,
        username: meta.username,
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: formatUserResponse(payload),
      });
    }
  );

  app.post('/api/auth/register', checkRateLimit, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const displayName =
      typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone =
      typeof body?.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    if (displayName.length < 2 || displayName.length > 80) {
      res.status(400).json({
        error: 'Ad və soyad minimum 2 simvol olmalıdır.',
      });
      return;
    }

    if (!EMAIL_REGEX.test(email) || email.length > 160) {
      res.status(400).json({
        error: 'Düzgün e-poçt ünvanı daxil edin.',
      });
      return;
    }

    if (isReservedAdminEmail(email)) {
      res.status(409).json({
        error: 'Bu e-poçt ünvanı artıq mövcuddur. Giriş bölməsindən daxil olun.',
      });
      return;
    }

    if (password.length < 6 || password.length > 64) {
      res.status(400).json({
        error: 'Şifrə minimum 6 simvol olmalıdır.',
      });
      return;
    }

    const store = readCredentialStore();
    const customers = store.customers || {};
    if (customers[email]) {
      res.status(409).json({
        error: 'Bu e-poçt ünvanı artıq qeydiyyatdan keçib.',
      });
      return;
    }

    const { salt, hash } = hashSecret(password);
    customers[email] = {
      email,
      displayName,
      ...(phone ? { phone } : {}),
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    store.customers = customers;
    writeCredentialStore(store);

    clearAttempts(req);
    const { token, payload } = signSessionToken({
      role: 'customer',
      account: 'customer',
      email,
      displayName,
      phone: phone || undefined,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: formatUserResponse(payload),
    });
  });

  app.post('/api/auth/login', checkRateLimit, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawIdentifier =
      typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    const rawPasscode =
      typeof body?.passcode === 'string' ? body.passcode.trim() : '';

    if (!rawPasscode) {
      res.status(400).json({
        error: 'Şifrə və ya giriş kodunu daxil edin.',
      });
      return;
    }

    // 1. Check explicit built-in admin/storefront-owner account identifier match
    const explicitAdminAccount = resolveAdminAccount(rawIdentifier);
    if (explicitAdminAccount) {
      const status = getAccountAuthStatus(explicitAdminAccount);
      if (!status.configured) {
        res.status(403).json({
          code: 'SETUP_REQUIRED',
          account: explicitAdminAccount,
          error: 'Bu hesab üçün ilkin giriş kodu hələ təyin edilməyib.',
        });
        return;
      }

      if (verifyAdminPasscode(explicitAdminAccount, rawPasscode)) {
        clearAttempts(req);
        const meta = ADMIN_ACCOUNTS[explicitAdminAccount];
        const { token, payload } = signSessionToken({
          role: 'admin',
          account: explicitAdminAccount,
          email: meta.email,
          displayName: meta.displayName,
          username: meta.username,
        });
        setSessionCookie(req, res, token);
        res.json({
          token,
          user: formatUserResponse(payload),
        });
        return;
      }

      recordFailedAttempt(req);
      res.status(401).json({
        error: 'İstifadəçi adı və ya şifrə yanlışdır.',
      });
      return;
    }

    // 2. Check Admin Panel custom users by username or linked email
    const store = readCredentialStore();
    if (rawIdentifier) {
      const normalizedId = rawIdentifier.toLowerCase();
      const adminUsers = store.adminUsers || {};
      const matchedPanelUser =
        (!RESERVED_OBJECT_KEYS.has(normalizedId) &&
        Object.prototype.hasOwnProperty.call(adminUsers, normalizedId)
          ? adminUsers[normalizedId]
          : undefined) ||
        Object.values(adminUsers).find(
          (u) => u.email && u.email.toLowerCase() === normalizedId
        );

      if (matchedPanelUser) {
        if (matchedPanelUser.active === false) {
          res.status(403).json({
            error: 'Bu istifadəçi hesabı deaktiv edilib.',
          });
          return;
        }
        if (
          verifyStoredSecret(rawPasscode, matchedPanelUser.salt, matchedPanelUser.hash)
        ) {
          clearAttempts(req);
          const { token, payload } = signSessionToken({
            role: 'admin',
            account: 'panel_user',
            email: matchedPanelUser.email || '',
            displayName: matchedPanelUser.displayName || matchedPanelUser.username,
            username: matchedPanelUser.username,
          });
          setSessionCookie(req, res, token);
          res.json({
            token,
            user: formatUserResponse(payload),
          });
          return;
        }
        recordFailedAttempt(req);
        res.status(401).json({
          error: 'İstifadəçi adı və ya şifrə yanlışdır.',
        });
        return;
      }
    }

    // 3. If identifier is blank, check whether the entered code directly matches a configured admin/owner code
    if (!rawIdentifier) {
      const candidateOrder: Array<'admin' | 'elman'> = ['admin', 'elman'];
      for (const account of candidateOrder) {
        if (
          getAccountAuthStatus(account).configured &&
          verifyAdminPasscode(account, rawPasscode)
        ) {
          clearAttempts(req);
          const meta = ADMIN_ACCOUNTS[account];
          const { token, payload } = signSessionToken({
            role: 'admin',
            account,
            email: meta.email,
            displayName: meta.displayName,
            username: meta.username,
          });
          setSessionCookie(req, res, token);
          res.json({
            token,
            user: formatUserResponse(payload),
          });
          return;
        }
      }

      recordFailedAttempt(req);
      res.status(401).json({
        error: 'E-poçt ünvanınızı və ya şifrənizi daxil edin.',
      });
      return;
    }

    // 4. Regular customer login by email
    const normalizedEmail = rawIdentifier.toLowerCase();
    const customersMap = store.customers || {};
    const customer =
      !RESERVED_OBJECT_KEYS.has(normalizedEmail) &&
      Object.prototype.hasOwnProperty.call(customersMap, normalizedEmail)
        ? customersMap[normalizedEmail]
        : undefined;
    if (customer && verifyStoredSecret(rawPasscode, customer.salt, customer.hash)) {
      clearAttempts(req);
      const { token, payload } = signSessionToken({
        role: 'customer',
        account: 'customer',
        email: customer.email,
        displayName: customer.displayName,
        phone: customer.phone,
      });
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: formatUserResponse(payload),
      });
      return;
    }

    recordFailedAttempt(req);
    res.status(401).json({
      error: 'İstifadəçi adı və ya şifrə yanlışdır.',
    });
  });

  app.get('/api/admin/users', (req: Request, res: Response) => {
    const caller = requireAdminManagerSession(req, res);
    if (!caller) return;

    const store = readCredentialStore();
    const users = Object.values(store.adminUsers || {})
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(sanitizeAdminUser);

    res.json({
      builtInAccounts: [
        getBuiltInAccountSummary('elman', caller.account),
        getBuiltInAccountSummary('admin', caller.account),
      ],
      users,
    });
  });

  app.post('/api/admin/users', (req: Request, res: Response) => {
    const caller = requireAdminManagerSession(req, res);
    if (!caller) return;

    const body = req.body as Record<string, unknown> | undefined;
    const rawUsername =
      typeof body?.username === 'string' ? body.username.trim() : '';
    const rawPassword =
      typeof body?.password === 'string' ? body.password.trim() : '';
    const displayName =
      typeof body?.displayName === 'string'
        ? body.displayName.trim().slice(0, 80)
        : '';
    const email =
      typeof body?.email === 'string'
        ? body.email.trim().toLowerCase().slice(0, 160)
        : '';
    const roleLabel =
      typeof body?.roleLabel === 'string'
        ? body.roleLabel.trim().slice(0, 40)
        : '';

    if (!USERNAME_REGEX.test(rawUsername)) {
      res.status(400).json({
        error:
          'İstifadəçi adı 2-40 simvol olmalı (hərf, rəqəm, nöqtə, defis və alt xətt) olmalıdır.',
      });
      return;
    }

    if (rawPassword.length < 6 || rawPassword.length > 64) {
      res.status(400).json({
        error: 'Parol minimum 6, maksimum 64 simvol olmalıdır.',
      });
      return;
    }

    if (email && !EMAIL_REGEX.test(email)) {
      res.status(400).json({
        error: 'Düzgün e-poçt ünvanı daxil edin.',
      });
      return;
    }

    const builtInMatch = resolveAdminAccount(rawUsername);
    if (builtInMatch === 'elman') {
      const status = getAccountAuthStatus('elman');
      if (status.source === 'env') {
        if (verifyAdminPasscode('elman', rawPassword)) {
          res.json({
            updatedBuiltIn: 'elman',
            alreadyMatchesEnv: true,
            builtInAccount: getBuiltInAccountSummary('elman', caller.account),
          });
          return;
        }
        res.status(409).json({
          error:
            'Elman hesabının parolu server Secrets (ELMAN_ACCESS_CODE) üzərindən təyin olunub. Parolu dəyişmək üçün AI Studio Secrets bölməsindən yeniləyin.',
        });
        return;
      }
      const store = readCredentialStore();
      store.elman = hashPasscode(rawPassword);
      writeCredentialStore(store);
      res.json({
        updatedBuiltIn: 'elman',
        builtInAccount: getBuiltInAccountSummary('elman', caller.account),
      });
      return;
    }

    if (builtInMatch === 'admin') {
      res.status(409).json({
        error:
          'Bu istifadəçi adı əsas admin hesabı üçün qorunur. Şifrəni hesab sətrindən yeniləyin.',
      });
      return;
    }

    if (email && isReservedAdminEmail(email)) {
      res.status(409).json({
        error: 'Bu e-poçt ünvanı əsas mağaza hesablarına aiddir.',
      });
      return;
    }

    const usernameKey = rawUsername.toLowerCase();
    if (RESERVED_OBJECT_KEYS.has(usernameKey)) {
      res.status(400).json({ error: 'Bu istifadəçi adına icazə verilmir.' });
      return;
    }
    const store = readCredentialStore();
    const adminUsers = store.adminUsers || {};
    if (Object.prototype.hasOwnProperty.call(adminUsers, usernameKey)) {
      res.status(409).json({
        error: 'Bu istifadəçi adı artıq mövcuddur.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const { salt, hash } = hashSecret(rawPassword);
    const created: StoredAdminUser = {
      usernameKey,
      username: rawUsername,
      displayName: displayName || rawUsername,
      ...(email ? { email } : {}),
      ...(roleLabel ? { roleLabel } : {}),
      active: true,
      salt,
      hash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    adminUsers[usernameKey] = created;
    store.adminUsers = adminUsers;
    writeCredentialStore(store);

    res.status(201).json({
      user: sanitizeAdminUser(created),
    });
  });

  app.patch('/api/admin/users/:usernameKey', (req: Request, res: Response) => {
    const caller = requireAdminManagerSession(req, res);
    if (!caller) return;

    const targetKey = decodeURIComponent(req.params.usernameKey || '')
      .trim()
      .toLowerCase();
    const body = req.body as Record<string, unknown> | undefined;
    const rawPassword =
      typeof body?.password === 'string' ? body.password.trim() : '';

    if (targetKey === 'elman' || targetKey === 'admin') {
      if (targetKey === 'admin' && caller.account !== 'admin') {
        res.status(403).json({
          error: 'Baş admin parolunu yalnız baş admin dəyişə bilər.',
        });
        return;
      }
      const status = getAccountAuthStatus(targetKey);
      if (status.source === 'env') {
        res.status(409).json({
          error: `Bu hesabın parolu server Secrets (${ADMIN_ACCOUNTS[targetKey].envVar}) üzərindən idarə olunur.`,
        });
        return;
      }
      if (rawPassword.length < 6 || rawPassword.length > 64) {
        res.status(400).json({
          error: 'Parol minimum 6, maksimum 64 simvol olmalıdır.',
        });
        return;
      }
      const store = readCredentialStore();
      store[targetKey] = hashPasscode(rawPassword);
      writeCredentialStore(store);
      res.json({
        builtInAccount: getBuiltInAccountSummary(targetKey, caller.account),
      });
      return;
    }

    if (RESERVED_OBJECT_KEYS.has(targetKey)) {
      res.status(404).json({ error: 'İstifadəçi tapılmadı.' });
      return;
    }
    const store = readCredentialStore();
    const adminUsers = store.adminUsers || {};
    const existing = Object.prototype.hasOwnProperty.call(adminUsers, targetKey)
      ? adminUsers[targetKey]
      : undefined;
    if (!existing) {
      res.status(404).json({ error: 'İstifadəçi tapılmadı.' });
      return;
    }

    if (typeof body?.password === 'string') {
      if (rawPassword.length < 6 || rawPassword.length > 64) {
        res.status(400).json({
          error: 'Parol minimum 6, maksimum 64 simvol olmalıdır.',
        });
        return;
      }
      const { salt, hash } = hashSecret(rawPassword);
      existing.salt = salt;
      existing.hash = hash;
    }

    if (typeof body?.displayName === 'string') {
      const nextName = body.displayName.trim().slice(0, 80);
      existing.displayName = nextName || existing.username;
    }

    if (typeof body?.roleLabel === 'string') {
      const nextRole = body.roleLabel.trim().slice(0, 40);
      if (nextRole) {
        existing.roleLabel = nextRole;
      } else {
        delete existing.roleLabel;
      }
    }

    if (typeof body?.email === 'string') {
      const nextEmail = body.email.trim().toLowerCase().slice(0, 160);
      if (nextEmail && !EMAIL_REGEX.test(nextEmail)) {
        res.status(400).json({ error: 'Düzgün e-poçt ünvanı daxil edin.' });
        return;
      }
      if (nextEmail && isReservedAdminEmail(nextEmail)) {
        res.status(409).json({
          error: 'Bu e-poçt ünvanı əsas mağaza hesablarına aiddir.',
        });
        return;
      }
      if (nextEmail) {
        existing.email = nextEmail;
      } else {
        delete existing.email;
      }
    }

    if (typeof body?.active === 'boolean') {
      existing.active = body.active;
    }

    existing.updatedAt = new Date().toISOString();
    adminUsers[targetKey] = existing;
    store.adminUsers = adminUsers;
    writeCredentialStore(store);

    res.json({ user: sanitizeAdminUser(existing) });
  });

  app.delete('/api/admin/users/:usernameKey', (req: Request, res: Response) => {
    const caller = requireAdminManagerSession(req, res);
    if (!caller) return;

    const targetKey = decodeURIComponent(req.params.usernameKey || '')
      .trim()
      .toLowerCase();
    if (targetKey === 'elman' || targetKey === 'admin') {
      res.status(400).json({
        error: 'Əsas mağaza hesabları silinə bilməz.',
      });
      return;
    }

    if (RESERVED_OBJECT_KEYS.has(targetKey)) {
      res.status(404).json({ error: 'İstifadəçi tapılmadı.' });
      return;
    }

    const store = readCredentialStore();
    const adminUsers = store.adminUsers || {};
    if (!Object.prototype.hasOwnProperty.call(adminUsers, targetKey)) {
      res.status(404).json({ error: 'İstifadəçi tapılmadı.' });
      return;
    }

    delete adminUsers[targetKey];
    store.adminUsers = adminUsers;
    writeCredentialStore(store);

    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const { token } = extractSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sessiya tapılmadı.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Sessiyanın müddəti bitib və ya etibarsızdır.' });
      return;
    }
    res.json({
      token,
      user: formatUserResponse(payload),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const { token } = extractSessionToken(req);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        revokedTokens.set(payload.jti, payload.exp);
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API marşrutu tapılmadı.' });
  });

  const httpServer = http.createServer(app);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
