import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_HTML_BYTES,
  checkAuthFailureLimit,
  checkDiscoverDailyLimit,
  checkGlobalDailyLimit,
  determineResearchOutcome,
  recordAuthFailure,
  resetRateLimitersForTest,
} from './server';

test('failed password limiter blocks an IP after 10 failures within 15 minutes and resets after window', () => {
  resetRateLimitersForTest();
  const base = Date.UTC(2027, 0, 1, 12, 0, 0);

  for (let i = 0; i < 10; i++) {
    assert.equal(checkAuthFailureLimit('1.2.3.4', base + i * 1000).allowed, true);
    recordAuthFailure('1.2.3.4', base + i * 1000);
  }

  // 11th attempt within 15 minutes is blocked with Retry-After
  const blocked = checkAuthFailureLimit('1.2.3.4', base + 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 15 * 60);

  // Different IP is unaffected
  assert.equal(checkAuthFailureLimit('5.6.7.8', base + 60_000).allowed, true);

  // After 15 minutes have elapsed from the first failure window, attempts are allowed again
  const afterWindow = base + 15 * 60 * 1000 + 1;
  assert.equal(checkAuthFailureLimit('1.2.3.4', afterWindow).allowed, true);
});

test('global daily cap allows 200 requests per UTC day across all IPs and resets next day', () => {
  resetRateLimitersForTest();
  const day1 = Date.UTC(2027, 0, 1, 23, 0, 0);

  for (let i = 0; i < 200; i++) {
    const res = checkGlobalDailyLimit(day1 + i * 100);
    assert.equal(res.allowed, true);
  }

  // 201st request on the same UTC day is rejected with Retry-After until next UTC midnight
  const blocked = checkGlobalDailyLimit(day1 + 200 * 100);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 24 * 60 * 60);

  // Next UTC day resets the counter
  const day2 = Date.UTC(2027, 0, 2, 0, 0, 1);
  assert.equal(checkGlobalDailyLimit(day2).allowed, true);
});

test('discover daily cap allows 20 searches per UTC day independently of research cap and resets next day', () => {
  resetRateLimitersForTest();
  const day1 = Date.UTC(2027, 0, 1, 18, 0, 0);

  for (let i = 0; i < 20; i++) {
    assert.equal(checkDiscoverDailyLimit(day1 + i * 100).allowed, true);
  }

  const blocked = checkDiscoverDailyLimit(day1 + 20 * 100);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 24 * 60 * 60);

  // Research daily cap remains unaffected
  assert.equal(checkGlobalDailyLimit(day1 + 25 * 100).allowed, true);

  // Next UTC day resets the discover counter
  const day2 = Date.UTC(2027, 0, 2, 0, 0, 1);
  assert.equal(checkDiscoverDailyLimit(day2).allowed, true);
});

test('research page limit is 2 MB and freemail leads always route to REVIEW', () => {
  assert.equal(MAX_HTML_BYTES, 2 * 1024 * 1024);

  assert.deepEqual(
    determineResearchOutcome({
      line: 'Your checkout page omits shipping transit estimates.',
      requireReview: false,
      reoonVerifiedSafe: true,
      isFreemail: true,
    }),
    { ok: true, outcome: 'REVIEW' }
  );

  assert.deepEqual(
    determineResearchOutcome({
      line: 'Your checkout page omits shipping transit estimates.',
      requireReview: false,
      reoonVerifiedSafe: true,
      isFreemail: false,
    }),
    { ok: true, outcome: 'READY' }
  );
});
