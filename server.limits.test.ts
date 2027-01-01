import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAuthFailureLimit,
  checkGlobalDailyLimit,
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
