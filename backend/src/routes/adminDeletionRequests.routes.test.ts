import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';

/**
 * #38 realm isolation, over HTTP. The deletion queue lists traveller emails and
 * can erase an account, so only a platform super-admin session may reach it.
 * Personal and agency sessions get the generic realm-mismatch 401 documented
 * in docs/roadmap-platform-admin.md (PA2), and the queue is never read.
 */

// The kill switch reads this once when config/env loads, and nearly every
// backend module loads config/env, so everything below is imported after.
process.env.PLATFORM_ADMIN_ENABLED = 'true';
const { default: adminRouter } = await import('./admin.routes.js');
const { errorHandler } = await import('../middleware/error.middleware.js');
const { default: AccountDeletionRequest } = await import('../models/AccountDeletionRequest.js');
const { default: Agency } = await import('../models/Agency.js');
const { default: User } = await import('../models/User.js');
const { signRealmToken } = await import('../services/auth/realm.js');

const personalId = '507f1f77bcf86cd799439011';
const agencyId = '507f1f77bcf86cd799439012';
const platformId = '507f1f77bcf86cd799439013';
const tenant = '507f1f77bcf86cd799439031';
const requestId = '507f1f77bcf86cd799439041';

const accounts: Record<string, any> = {
  [personalId]: { _id: personalId, accountType: 'personal', status: 'active', tokenVersion: 0 },
  [agencyId]: {
    _id: agencyId,
    accountType: 'agency',
    agencyId: tenant,
    status: 'active',
    tokenVersion: 0,
  },
  [platformId]: {
    _id: platformId,
    accountType: 'platform',
    platformRole: 'super_admin',
    status: 'active',
    tokenVersion: 0,
  },
};

const tokens = {
  personal: signRealmToken({ userId: personalId, realm: 'personal', tokenVersion: 0 }),
  agency: signRealmToken({ userId: agencyId, realm: 'agency', agencyId: tenant, tokenVersion: 0 }),
  platform: signRealmToken({
    userId: platformId,
    realm: 'platform',
    role: 'super_admin',
    tokenVersion: 0,
  }),
};

const query = (value: any): any =>
  Object.assign(Promise.resolve(value), {
    select: () => query(value),
    lean: () => Promise.resolve(value),
  });

async function server(t: TestContext) {
  const reads = { queue: 0, decisions: 0 };
  t.mock.method(User, 'findById', (id: any) => query(accounts[String(id)] ?? null));
  t.mock.method(Agency, 'findById', () => query({ status: 'active' }));
  t.mock.method(AccountDeletionRequest, 'aggregate', async () => {
    reads.queue += 1;
    return [];
  });
  t.mock.method(AccountDeletionRequest, 'findOne', () => {
    reads.decisions += 1;
    return query(null);
  });

  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRouter);
  app.use(errorHandler);
  const http = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => http.once('listening', resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        http.close((error) => (error ? reject(error) : resolve()))
      )
  );
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}/api/admin`;

  async function call(path: string, token: string, method = 'GET', body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: (await response.json()) as any };
  }

  return { call, reads };
}

const routes: Array<[string, string, unknown?]> = [
  ['/deletion-requests', 'GET'],
  [`/deletion-requests/${requestId}/complete`, 'POST', {}],
  [`/deletion-requests/${requestId}/reject`, 'POST', { note: 'Owns a shared trip' }],
];

test('personal and agency sessions cannot reach the deletion queue', async (t) => {
  const { call, reads } = await server(t);
  for (const realm of ['personal', 'agency'] as const) {
    for (const [path, method, body] of routes) {
      const response = await call(path, tokens[realm], method, body);
      assert.equal(response.status, 401, `${realm} ${method} ${path}`);
    }
  }
  assert.deepEqual(reads, { queue: 0, decisions: 0 });
});

test('a platform super-admin reads the queue and gets a 404 for an unknown request', async (t) => {
  const { call, reads } = await server(t);

  const listed = await call('/deletion-requests', tokens.platform);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.requests, []);
  assert.deepEqual(listed.body.totals, { pending: 0, completed: 0, rejected: 0 });

  const missing = await call(`/deletion-requests/${requestId}/complete`, tokens.platform, 'POST', {});
  assert.equal(missing.status, 404);
  assert.ok(reads.queue > 0);
  assert.equal(reads.decisions, 1);
});

test('a rejection without a note is refused before the service runs', async (t) => {
  const { call, reads } = await server(t);
  const response = await call(`/deletion-requests/${requestId}/reject`, tokens.platform, 'POST', {});
  assert.equal(response.status, 400);
  assert.equal(reads.decisions, 0);
});
