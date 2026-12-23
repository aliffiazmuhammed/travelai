import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBooleanFlag, parseFellowshipFlag } from './features.js';

test('fellowship defaults to enabled and honours explicit overrides', () => {
  assert.equal(parseFellowshipFlag(undefined), true);
  assert.equal(parseFellowshipFlag('true'), true);
  for (const value of ['false', 'off', '0', '', 'unknown']) {
    assert.equal(parseFellowshipFlag(value), false);
  }
});

test('parseBooleanFlag: fails closed for missing, empty or false values', () => {
  for (const value of [undefined, '', ' ', 'false', 'FALSE', '0', 'no', 'off', 'random']) {
    assert.equal(parseBooleanFlag(value), false, `${String(value)} must be false`);
  }
});

test('parseBooleanFlag: accepts only explicit truthy values', () => {
  for (const value of ['true', 'TRUE', '1', 'yes', 'YES', 'on', ' on ']) {
    assert.equal(parseBooleanFlag(value), true, `${value} must be true`);
  }
});
