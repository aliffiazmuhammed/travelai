import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../config/env.js';
import { getAuthConfig } from './auth.controller.js';

/**
 * #36: `/forgot-password` must not promise an email the server cannot send.
 * The public config tells clients whether reset by email is available.
 */

const originals = { emailEnabled: env.EMAIL_ENABLED, resendKey: env.RESEND_API_KEY };

test.after(() => {
  (env as any).EMAIL_ENABLED = originals.emailEnabled;
  (env as any).RESEND_API_KEY = originals.resendKey;
});

async function readConfig(): Promise<any> {
  return new Promise((resolve, reject) => {
    const res: any = {
      setHeader: () => res,
      status: () => res,
      json: (body: unknown) => resolve(body),
    };
    getAuthConfig({} as any, res, reject);
  });
}

test('password reset is available only when email is enabled with a provider key', async () => {
  (env as any).EMAIL_ENABLED = true;
  (env as any).RESEND_API_KEY = 'test-key';
  assert.deepEqual((await readConfig()).passwordReset, { available: true });
});

test('password reset is unavailable when email is off', async () => {
  (env as any).EMAIL_ENABLED = false;
  (env as any).RESEND_API_KEY = 'test-key';
  assert.deepEqual((await readConfig()).passwordReset, { available: false });
});

test('password reset is unavailable when the provider key is missing', async () => {
  (env as any).EMAIL_ENABLED = true;
  (env as any).RESEND_API_KEY = undefined;
  assert.deepEqual((await readConfig()).passwordReset, { available: false });
});
