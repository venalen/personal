import request from 'supertest';
import app from '../app';
import { SESSION_COOKIE, createSessionToken } from '../auth';

/** A test client that is already signed in. */
export function api() {
  return request.agent(app).set('Cookie', `${SESSION_COOKIE}=${createSessionToken()}`);
}
