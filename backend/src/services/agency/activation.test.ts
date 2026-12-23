import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateAgencyAccountSchema } from '../../schemas/agency.schema.js';
import {
  AGENCY_ACTIVATION_TTL_HOURS,
  buildActivationPath,
  hashActivationToken,
  isActivationTokenUsable,
  mintActivationToken,
  projectActivationPreview,
} from './activation.js';

/**
 * Phase 31 / Issue #18: approved partner activation link invariants.
 * Ensures tokens are high-entropy, hashed at rest, time-limited, single-use,
 * revocable on resend, and never leak internal IDs or reusable passwords.
 */

test('activation tokens are 256-bit base64url strings hashed with SHA-256', () => {
  const tokenA = mintActivationToken();
  const tokenB = mintActivationToken();
  assert.ok(tokenA.length >= 43);
  assert.match(tokenA, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(tokenA, tokenB);

  const hashA = hashActivationToken(tokenA);
  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashActivationToken(`  ${tokenA}  `));
  assert.notEqual(hashA, tokenA);
  assert.equal(buildActivationPath(tokenA), `/agency/activate/${tokenA}`);
});

test('expired, replayed, and revoked activation tokens are rejected', () => {
  const now = new Date('2026-04-10T12:00:00.000Z');
  const future = new Date(now.getTime() + AGENCY_ACTIVATION_TTL_HOURS * 3600 * 1000);
  const past = new Date(now.getTime() - 1000);

  assert.equal(isActivationTokenUsable({ expiresAt: future }, now), true);
  assert.equal(isActivationTokenUsable({ expiresAt: past }, now), false);
  assert.equal(
    isActivationTokenUsable({ expiresAt: future, usedAt: now }, now),
    false
  );
  assert.equal(
    isActivationTokenUsable({ expiresAt: future, revokedAt: now }, now),
    false
  );
  assert.equal(isActivationTokenUsable({ expiresAt: now }, now), false);
});

test('activation preview strictly returns workspace, agency name, email, and expiry', () => {
  const expiresAt = new Date('2026-04-12T12:00:00.000Z');
  const preview = projectActivationPreview({
    agency: { name: 'Alpine Ridge', slug: 'alpine-ridge' },
    user: { email: 'owner@alpineridge.example' },
    expiresAt,
  });

  assert.deepEqual(preview, {
    agencyName: 'Alpine Ridge',
    workspace: 'alpine-ridge',
    email: 'owner@alpineridge.example',
    expiresAt: expiresAt.toISOString(),
  });
  assert.equal('password' in preview, false);
  assert.equal('temporaryPassword' in preview, false);
});

test('activation request schema enforces strict shape and requires a password', () => {
  assert.deepEqual(
    activateAgencyAccountSchema.parse({
      password: 'Str0ng!Password123',
      name: '  Asha Rao  ',
    }),
    { password: 'Str0ng!Password123', name: 'Asha Rao' }
  );
  assert.throws(() => activateAgencyAccountSchema.parse({ password: '' }));
  assert.throws(() =>
    activateAgencyAccountSchema.parse({
      password: 'Str0ng!Password123',
      agencyId: '507f1f77bcf86cd799439011',
    })
  );
  assert.throws(() =>
    activateAgencyAccountSchema.parse({
      password: 'Str0ng!Password123',
      role: 'owner',
    })
  );
});
