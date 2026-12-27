import { beforeAll, beforeEach, afterAll } from 'vitest';
import { migrate } from '../migrate';
import pool from '../db';

process.env.APP_PASSPHRASE = 'test-passphrase';

beforeAll(async () => {
  await migrate();
});

beforeEach(async () => {
  await pool.query('TRUNCATE bank_imports, recurring_rules, transactions, payments RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await pool.end();
});
