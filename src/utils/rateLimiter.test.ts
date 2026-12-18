import test from 'node:test';
import assert from 'node:assert/strict';
import { FixedWindowRateLimiter } from './rateLimiter.ts';

test('FixedWindowRateLimiter enforces caps and resets after window expires', () => {
  const limiter = new FixedWindowRateLimiter({ maxRequests: 2, windowMs: 1000 });
  assert.equal(limiter.allow('ip1', 1000).ok, true);
  assert.equal(limiter.allow('ip1', 1200).ok, true);
  const blocked = limiter.allow('ip1', 1500);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.retryAfterSec, 1);
  assert.equal(limiter.allow('ip1', 2001).ok, true);
});

test('FixedWindowRateLimiter bounds client buckets and admits a new client after expiry', () => {
  const limiter = new FixedWindowRateLimiter({ maxRequests: 2, windowMs: 1000, maxClients: 2 });

  assert.equal(limiter.allow('ip1', 1000).ok, true);
  assert.equal(limiter.allow('ip2', 1000).ok, true);
  assert.deepEqual(limiter.allow('ip3', 1100), { ok: false, retryAfterSec: 1 });
  assert.equal(limiter.allow('ip1', 1200).ok, true);
  assert.equal(limiter.allow('ip3', 2000).ok, true);
});
