import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

type AccountKey = 'elman' | 'admin' | 'customer';
type UserRole = 'admin' | 'customer';

interface StoredCredential {
  salt: string;
  hash: string;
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
  elman?: StoredCredential;
  admin?: StoredCredential;
  customers?: Record<string, StoredCustomer>;
}

interface SessionPayload {
  jti: string;
  role: UserRole;
  account: AccountKey;
  email: string;
  displayName: string;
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

const SIGNING_KEY =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? crypto.createHash('sha256').update(process.env.SESSION_SECRET.trim()).digest()
    : crypto.randomBytes(32);

const revokedTokens = new Map<string, number>();
const attemptTracker = new Map<string, { count: number; resetAt: number }>();

const ADMIN_ACCOUNTS: Record<
  'elman' | 'admin',
  {
    account: 'elman' | 'admin';
    email: string;
    displayName: string;
    envVar: 'ELMAN_ACCESS_CODE' | 'ADMIN_ACCESS_CODE';
    aliases: string[];
  }
> = {
  elman: {
    account: 'elman',
    email: 'elman.axundov.2021@gmail.com',
    displayName: 'Elman',
    envVar: 'ELMAN_ACCESS_CODE',
    aliases: ['elman', 'elman axundov', 'elman.axundov.2021@gmail.com'],
  },
  admin: {
    account: 'admin',
    email: 'sabirismayil01@gmail.com',
    displayName: 'Sabir (Baş Admin)',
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
} {
  const envName = ADMIN_ACCOUNTS[account].envVar;
  const envVal = process.env[envName]?.trim();
  if (envVal && envVal.length > 0) {
    return { configured: true, source: 'env' };
  }
  const store = readCredentialStore();
  const stored = store[account];
  if (stored?.hash && stored?.salt) {
    return { configured: true, source: 'claimed' };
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

function signSessionToken(data: {
  role: UserRole;
  account: AccountKey;
  email: string;
  displayName: string;
  phone?: string;
}): { token: string; payload: SessionPayload } {
  const now = Date.now();
  const payload: SessionPayload = {
    jti: crypto.randomUUID(),
    role: data.role,
    account: data.account,
    email: data.email,
    displayName: data.displayName,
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

function formatUserResponse(payload: SessionPayload) {
  return {
    role: payload.role,
    account: payload.account,
    email: payload.email,
    displayName: payload.displayName,
    ...(payload.phone ? { phone: payload.phone } : {}),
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
    res.json({
      elmanConfigured: elmanStatus.configured,
      elmanSource: elmanStatus.source,
      adminConfigured: adminStatus.configured,
      adminSource: adminStatus.source,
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
    });
    res.status(201).json({
      token,
      user: formatUserResponse(payload),
    });
  });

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

    // 1. Check explicit admin/storefront-owner account identifier match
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
        });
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

    // 2. If identifier is blank, check whether the entered code directly matches a configured admin/owner code
    if (!rawIdentifier) {
      const candidateOrder: Array<'admin' | 'elman'> = ['admin', 'elman'];
      for (const account of candidateOrder) {
        if (getAccountAuthStatus(account).configured && verifyAdminPasscode(account, rawPasscode)) {
          clearAttempts(req);
          const meta = ADMIN_ACCOUNTS[account];
          const { token, payload } = signSessionToken({
            role: 'admin',
            account,
            email: meta.email,
            displayName: meta.displayName,
          });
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

    // 3. Regular customer login by email
    const normalizedEmail = rawIdentifier.toLowerCase();
    const store = readCredentialStore();
    const customer = store.customers?.[normalizedEmail];
    if (customer && verifyStoredSecret(rawPasscode, customer.salt, customer.hash)) {
      clearAttempts(req);
      const { token, payload } = signSessionToken({
        role: 'customer',
        account: 'customer',
        email: customer.email,
        displayName: customer.displayName,
        phone: customer.phone,
      });
      res.json({
        token,
        user: formatUserResponse(payload),
      });
      return;
    }

    recordFailedAttempt(req);
    res.status(401).json({
      error: 'E-poçt ünvanı və ya şifrə yanlışdır.',
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sessiya tapılmadı.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sessiyanın müddəti bitib və ya etibarsızdır.' });
      return;
    }
    res.json({
      user: formatUserResponse(payload),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        revokedTokens.set(payload.jti, payload.exp);
      }
    }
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
