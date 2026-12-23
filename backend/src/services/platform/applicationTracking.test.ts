import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applicationStatusTokenParamSchema,
  correctAgencyApplicationSchema,
  emailVerificationTokenParamSchema,
  requestApplicationCorrectionSchema,
} from '../../schemas/agencyApplications.schema.js';
import {
  APPLICATION_STATUS_TOKEN_BYTES,
  AGENCY_EMAIL_VERIFICATION_TTL_HOURS,
  canApplicationHoldWorkspace,
  canApproveApplication,
  generateApplicationStatusToken,
  hashApplicationStatusToken,
  hashEmailVerificationToken,
  isEmailVerificationTokenUsable,
  mintEmailVerificationToken,
  normalizeApplicationStatusToken,
  normalizeEmailVerificationToken,
  projectApplicantStatus,
} from './applicationTracking.js';

/**
 * Phase 30 / Issue #17: private partner application tracking policy checks.
 * Covers token entropy & hashing, strict allowlist projection (never leaking
 * internal reviewer fields), correction/declined invariants, and workspace
 * isolation for pending/rejected applications.
 */

test('status tokens are high-entropy lowercase hex and hashed with SHA-256', () => {
  const tokenA = generateApplicationStatusToken();
  const tokenB = generateApplicationStatusToken();
  assert.equal(tokenA.length, APPLICATION_STATUS_TOKEN_BYTES * 2);
  assert.match(tokenA, /^[a-f0-9]+$/);
  assert.notEqual(tokenA, tokenB);

  const hashUpper = hashApplicationStatusToken(`  ${tokenA.toUpperCase()}  `);
  const hashLower = hashApplicationStatusToken(tokenA);
  assert.equal(hashUpper, hashLower);
  assert.equal(hashLower.length, 64);
  assert.notEqual(hashLower, tokenA);
});

test('invalid status tokens are rejected without leaking details', () => {
  assert.throws(() => normalizeApplicationStatusToken(''), /not found/);
  assert.throws(() => normalizeApplicationStatusToken('short'), /not found/);
  assert.throws(() => normalizeApplicationStatusToken('z'.repeat(48)), /not found/);
  assert.throws(() => applicationStatusTokenParamSchema.parse({ token: 'abc123' }));

  const valid = generateApplicationStatusToken();
  assert.equal(
    applicationStatusTokenParamSchema.parse({ token: valid.toUpperCase() }).token,
    valid
  );
});

test('projectApplicantStatus strictly omits internal fields and hashes', () => {
  const createdAt = new Date('2026-04-01T10:00:00.000Z');
  const requestedAt = new Date('2026-04-02T12:00:00.000Z');

  const projected = projectApplicantStatus({
    _id: '507f1f77bcf86cd799439011',
    name: 'Blue Horizon Travels',
    email: 'ops@agency.in',
    phone: '+919876543210',
    note: 'Small group treks',
    status: 'pending',
    emailVerifiedAt: null,
    correctionRequestedNote: 'Please confirm your phone number.',
    correctionRequestedAt: requestedAt,
    decisionNote: 'INTERNAL ONLY: possible duplicate of another lead',
    decidedBy: '507f1f77bcf86cd799439012',
    agencyId: '507f1f77bcf86cd799439013',
    ownerUserId: '507f1f77bcf86cd799439014',
    statusTokenHash: 'secret-hash-value',
    createdAt,
  });

  assert.equal(projected.status, 'pending');
  assert.equal(projected.emailVerified, false);
  assert.equal(projected.needsCorrection, true);
  assert.equal(projected.correctionNote, 'Please confirm your phone number.');
  assert.equal(projected.correctionRequestedAt, requestedAt.toISOString());
  assert.equal(projected.submittedAt, createdAt.toISOString());

  const keys = Object.keys(projected);
  for (const forbidden of [
    '_id',
    'decisionNote',
    'decidedBy',
    'agencyId',
    'ownerUserId',
    'statusTokenHash',
  ]) {
    assert.equal(keys.includes(forbidden), false, `must not expose ${forbidden}`);
  }
});

test('declined and approved applications hide correction notices and internal decision notes', () => {
  const decidedAt = new Date('2026-04-03T09:00:00.000Z');
  const rejected = projectApplicantStatus({
    name: 'Summit Co',
    email: 'team@summit.in',
    phone: '+919876543210',
    status: 'rejected',
    emailVerifiedAt: new Date('2026-04-01T11:00:00.000Z'),
    correctionRequestedNote: 'Old request',
    correctionRequestedAt: new Date('2026-04-02T09:00:00.000Z'),
    decisionNote: 'Internal risk check failed',
    createdAt: new Date('2026-04-01T10:00:00.000Z'),
    decidedAt,
  });

  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.emailVerified, true);
  assert.equal(rejected.needsCorrection, false);
  assert.equal(rejected.correctionNote, undefined);
  assert.equal(rejected.correctionRequestedAt, undefined);
  assert.equal(rejected.decidedAt, decidedAt.toISOString());
  assert.equal('decisionNote' in rejected, false);
});

test('correction patch accepts valid email changes and rejects unknown fields or empty payloads', () => {
  assert.deepEqual(
    correctAgencyApplicationSchema.parse({ name: '  Blue Horizon  ' }),
    { name: 'Blue Horizon' }
  );
  assert.deepEqual(
    correctAgencyApplicationSchema.parse({ email: '  New@Agency.IN ' }),
    { email: 'new@agency.in' }
  );
  assert.throws(() => correctAgencyApplicationSchema.parse({}));
  assert.throws(() =>
    correctAgencyApplicationSchema.parse({ email: 'not-an-email' })
  );
  assert.throws(() =>
    correctAgencyApplicationSchema.parse({ status: 'approved' })
  );
  assert.throws(() =>
    correctAgencyApplicationSchema.parse({ name: 'Blue Horizon', agencyId: '123' })
  );
  assert.throws(() =>
    correctAgencyApplicationSchema.parse({ phone: '9876543210' })
  );
});

test('mailbox verification proof tokens are separate from tracking tokens and strictly scoped', () => {
  const tracking = generateApplicationStatusToken();
  const proof = mintEmailVerificationToken();
  assert.ok(proof.length >= 43);
  assert.notEqual(proof, tracking);
  assert.equal(hashEmailVerificationToken(proof).length, 64);
  assert.notEqual(hashEmailVerificationToken(proof), proof);
  assert.equal(emailVerificationTokenParamSchema.parse({ token: proof }).token, proof);
  assert.equal(normalizeEmailVerificationToken(proof), proof);

  const now = new Date('2026-04-10T10:00:00.000Z');
  const future = new Date(now.getTime() + AGENCY_EMAIL_VERIFICATION_TTL_HOURS * 3600 * 1000);
  const past = new Date(now.getTime() - 1000);

  assert.equal(
    isEmailVerificationTokenUsable({ email: 'ops@agency.in', expiresAt: future }, 'ops@agency.in', now),
    true
  );
  // Expired, replayed, revoked, or email-changed proofs must all fail.
  assert.equal(
    isEmailVerificationTokenUsable({ email: 'ops@agency.in', expiresAt: past }, 'ops@agency.in', now),
    false
  );
  assert.equal(
    isEmailVerificationTokenUsable({ email: 'ops@agency.in', expiresAt: future, usedAt: now }, 'ops@agency.in', now),
    false
  );
  assert.equal(
    isEmailVerificationTokenUsable({ email: 'ops@agency.in', expiresAt: future, revokedAt: now }, 'ops@agency.in', now),
    false
  );
  assert.equal(
    isEmailVerificationTokenUsable({ email: 'old@agency.in', expiresAt: future }, 'new@agency.in', now),
    false
  );
  // Short/invalid tokens fail validation.
  assert.throws(() => normalizeEmailVerificationToken('short'), /invalid or has expired/);
});

test('only verified pending applications can be approved (and therefore activated)', () => {
  assert.equal(canApproveApplication({ status: 'pending', emailVerifiedAt: null }), false);
  assert.equal(canApproveApplication({ status: 'pending', emailVerifiedAt: undefined }), false);
  assert.equal(
    canApproveApplication({ status: 'rejected', emailVerifiedAt: new Date() }),
    false
  );
  assert.equal(
    canApproveApplication({ status: 'approved', emailVerifiedAt: new Date() }),
    false
  );
  assert.equal(
    canApproveApplication({ status: 'pending', emailVerifiedAt: new Date() }),
    true
  );
});

test('admin correction request schema requires a clear bounded note', () => {
  assert.deepEqual(
    requestApplicationCorrectionSchema.parse({ note: '  Add your support phone number. ' }),
    { note: 'Add your support phone number.' }
  );
  assert.throws(() => requestApplicationCorrectionSchema.parse({ note: 'no' }));
  assert.throws(() =>
    requestApplicationCorrectionSchema.parse({ note: 'x'.repeat(501) })
  );
  assert.throws(() =>
    requestApplicationCorrectionSchema.parse({ note: 'Update phone', internal: true })
  );
});

test('pending and rejected applications can never hold a workspace', () => {
  assert.equal(canApplicationHoldWorkspace({ status: 'pending' }), false);
  assert.equal(
    canApplicationHoldWorkspace({ status: 'pending', agencyId: '507f1f77bcf86cd799439013' }),
    false
  );
  assert.equal(
    canApplicationHoldWorkspace({ status: 'rejected', agencyId: '507f1f77bcf86cd799439013' }),
    false
  );
  assert.equal(canApplicationHoldWorkspace({ status: 'approved' }), false);
  assert.equal(
    canApplicationHoldWorkspace({ status: 'approved', agencyId: '507f1f77bcf86cd799439013' }),
    true
  );
});
