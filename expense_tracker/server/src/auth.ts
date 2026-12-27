import crypto from 'crypto';
import { Router, Request, Response, RequestHandler } from 'express';
import { HttpError } from './errors';

export const SESSION_COOKIE = 'session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function getPassphrase(): string {
  const passphrase = process.env.APP_PASSPHRASE;
  if (!passphrase) {
    throw new Error('APP_PASSPHRASE is not set. Add it to .env, or to the deployment\'s variables.');
  }
  return passphrase;
}

/** Stops the server from starting without a passphrase. */
export function assertAuthConfigured(): void {
  getPassphrase();
}

// The signing key comes from the passphrase, so changing it signs everyone out.
// scrypt makes guessing the passphrase from a leaked cookie expensive.
let cachedKey: { passphrase: string; key: Buffer } | null = null;
function signingKey(): Buffer {
  const passphrase = getPassphrase();
  if (cachedKey?.passphrase !== passphrase) {
    cachedKey = { passphrase, key: crypto.scryptSync(passphrase, 'expense-tracker-session', 32) };
  }
  return cachedKey.key;
}

function safeEqual(a: string, b: string): boolean {
  const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function sign(expiresAt: string): string {
  return crypto.createHmac('sha256', signingKey()).update(expiresAt).digest('base64url');
}

export function createSessionToken(expiresAt = Date.now() + SESSION_MS): string {
  return `${expiresAt}.${sign(String(expiresAt))}`;
}

function isValidToken(token: string): boolean {
  const [expiresAt, signature, ...rest] = token.split('.');
  if (!expiresAt || !signature || rest.length > 0) return false;
  return safeEqual(signature, sign(expiresAt)) && Number(expiresAt) > Date.now();
}

function isAuthenticated(req: Request): boolean {
  const prefix = `${SESSION_COOKIE}=`;
  return (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .some((part) => part.startsWith(prefix) && isValidToken(part.slice(prefix.length)));
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!isAuthenticated(req)) throw new HttpError(401, 'Please enter the passphrase');
  next();
};

const failures = new Map<string, { count: number; resetAt: number }>();

export function resetLoginThrottle(): void {
  failures.clear();
}

export const sessionRouter = Router();

sessionRouter.get('/', (req: Request, res: Response) => {
  res.json({ authenticated: isAuthenticated(req) });
});

sessionRouter.post('/', (req: Request, res: Response) => {
  const now = Date.now();
  for (const [ip, entry] of failures) {
    if (entry.resetAt <= now) failures.delete(ip);
  }

  const ip = req.ip ?? 'unknown';
  const entry = failures.get(ip) ?? { count: 0, resetAt: now + FAILURE_WINDOW_MS };
  if (entry.count >= MAX_FAILURES) {
    throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  }

  const passphrase = req.body?.passphrase;
  if (typeof passphrase !== 'string' || !safeEqual(passphrase, getPassphrase())) {
    entry.count++;
    failures.set(ip, entry);
    throw new HttpError(401, 'Wrong passphrase');
  }

  failures.delete(ip);
  // No maxAge: the browser drops the cookie when it closes.
  res.cookie(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure,
  });
  res.json({ authenticated: true });
});
