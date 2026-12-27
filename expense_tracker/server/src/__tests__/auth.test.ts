import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app';
import { SESSION_COOKIE, assertAuthConfigured, createSessionToken, resetLoginThrottle } from '../auth';

const login = (passphrase: unknown) => request(app).post('/api/session').send({ passphrase });
const getWithCookie = (token: string) =>
  request(app).get('/api/transactions').set('Cookie', `${SESSION_COOKIE}=${token}`);

describe('Authentication', () => {
  beforeEach(resetLoginThrottle);

  it.each([
    ['get', '/api/transactions'],
    ['post', '/api/transactions'],
    ['put', '/api/transactions/1'],
    ['delete', '/api/transactions/1'],
    ['get', '/api/payments'],
    ['delete', '/api/payments/1'],
    ['get', '/api/recurring'],
    ['put', '/api/recurring/1/activate'],
    ['get', '/api/balance'],
    ['get', '/api/config'],
    ['get', '/API/transactions'],
  ] as const)('%s %s needs a session', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it('signs in with the right passphrase', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/session').send({ passphrase: 'test-passphrase' });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await agent.get('/api/session')).body).toEqual({ authenticated: true });
    expect((await agent.get('/api/transactions')).status).toBe(200);
  });

  it.each(['wrong', '', undefined, 5, ['test-passphrase']])('rejects passphrase %j', async (value) => {
    const res = await login(value);
    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('rejects expired, tampered and malformed sessions', async () => {
    const expired = createSessionToken(Date.now() - 1000);
    const signature = createSessionToken().split('.')[1];
    for (const token of [expired, `${Date.now() + 1e12}.${signature}`, signature, '.', '']) {
      expect((await getWithCookie(token)).status).toBe(401);
    }
  });

  it('signs everyone out when the passphrase changes', async () => {
    const token = createSessionToken();
    expect((await getWithCookie(token)).status).toBe(200);
    process.env.APP_PASSPHRASE = 'changed';
    try {
      expect((await getWithCookie(token)).status).toBe(401);
    } finally {
      process.env.APP_PASSPHRASE = 'test-passphrase';
    }
  });

  it('blocks further attempts after 10 failures', async () => {
    for (let i = 0; i < 10; i++) expect((await login('wrong')).status).toBe(401);
    expect((await login('test-passphrase')).status).toBe(429);
  });

  it('refuses to start without a passphrase', () => {
    delete process.env.APP_PASSPHRASE;
    try {
      expect(assertAuthConfigured).toThrow(/APP_PASSPHRASE/);
    } finally {
      process.env.APP_PASSPHRASE = 'test-passphrase';
    }
  });
});
