import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBudget,
  formatDateRange,
  formatDateTime,
  formatMonth,
  formatPace,
} from '../src/lib/format.js';

test('formatMonth spells out a YYYY-MM month', () => {
  assert.equal(formatMonth('2027-07'), 'July 2027');
  assert.equal(formatMonth('2027-12'), 'December 2027');
});

test('formatDateRange reads stored calendar days, not raw ISO strings', () => {
  assert.equal(
    formatDateRange('2027-07-03', '2027-07-05'),
    '3 Jul 2027 – 5 Jul 2027',
  );
  assert.equal(
    formatDateRange('2027-07-03T00:00:00.000Z', '2027-07-05T23:59:59.999Z'),
    '3 Jul 2027 – 5 Jul 2027',
  );
  assert.equal(formatDateRange('2027-07-03', '2027-07-03'), '3 Jul 2027');
});

test('formatDateTime uses day-month order and drops seconds', () => {
  assert.equal(
    formatDateTime('2027-08-01T00:00:00Z', { timeZone: 'Asia/Kolkata' }),
    '1 Aug 2027, 5:30 am',
  );
  assert.equal(formatDateTime('not a date'), '');
});

test('formatBudget writes each amount with its currency symbol and grouping', () => {
  assert.equal(
    formatBudget({ min: 8000, max: 15000, currency: 'INR' }),
    '₹8,000 – ₹15,000',
  );
  assert.equal(
    formatBudget({ min: 150000, max: 1500000, currency: 'INR' }),
    '₹1,50,000 – ₹15,00,000',
  );
  assert.equal(formatBudget({ min: 900, max: 1200, currency: 'USD' }), '$900 – $1,200');
  assert.equal(formatBudget({ min: 500, max: 500, currency: 'EUR' }), '€500');
});

test('formatBudget shows an open-ended range when there is no maximum', () => {
  assert.equal(formatBudget({ min: 8000, currency: 'GBP' }), '£8,000+');
});

test('formatPace uses one label set for every pace value', () => {
  assert.equal(formatPace('relaxed'), 'Relaxed');
  assert.equal(formatPace('balanced'), 'Balanced');
  assert.equal(formatPace('active'), 'Active');
  // The plan form stores the itinerary pace 'packed' for a fellowship's 'active'.
  assert.equal(formatPace('packed'), 'Active');
  assert.equal(formatPace(''), '');
  assert.equal(formatPace(undefined), '');
});
