import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountDeletionRequestSchema } from './auth.schema.js';
import { buildAccountDeletionRequestBody } from '../../../frontend/src/lib/accountDeletion.js';

/**
 * #33: the settings page posted `{ reason }` while the API requires
 * `confirm: true`, so every request failed with 400. These parse the exact
 * body the frontend builds, so the two sides cannot drift again.
 */

const parseSent = (reason?: string) =>
  accountDeletionRequestSchema.safeParse(
    JSON.parse(JSON.stringify(buildAccountDeletionRequestBody(reason)))
  );

test('the body sent without a reason passes the API schema', () => {
  const result = parseSent();
  assert.equal(result.success, true);
  assert.equal(result.data?.confirm, true);
  assert.equal(result.data?.reason, undefined);
});

test('a blank reason is dropped and still passes', () => {
  const result = parseSent('   ');
  assert.equal(result.success, true);
  assert.equal(result.data?.reason, undefined);
});

test('a reason is trimmed and kept', () => {
  const result = parseSent('  Moving on  ');
  assert.equal(result.success, true);
  assert.equal(result.data?.reason, 'Moving on');
});

test('the API still rejects a body without confirm', () => {
  assert.equal(accountDeletionRequestSchema.safeParse({ reason: 'x' }).success, false);
});

test('a missing confirm explains itself instead of a type error', () => {
  const result = accountDeletionRequestSchema.safeParse({});
  assert.equal(result.success, false);
  assert.equal(
    result.error?.issues[0]?.message,
    'Confirm that you want to request account deletion.'
  );
});
