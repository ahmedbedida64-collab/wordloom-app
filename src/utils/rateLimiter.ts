/** Lightweight fixed-window per-client limiter for API endpoints. */
export class FixedWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxClients: number;
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(options: { maxRequests: number; windowMs: number; maxClients?: number }) {
    this.maxRequests = Math.max(1, options.maxRequests);
    this.windowMs = Math.max(100, options.windowMs);
    this.maxClients = Math.max(1, Math.floor(options.maxClients ?? 2048));
  }

  allow(clientKey: string, now: number = Date.now()): { ok: boolean; retryAfterSec: number } {
    const existing = this.buckets.get(clientKey);
    if (existing && existing.resetAt > now) {
      if (existing.count >= this.maxRequests) {
        return {
          ok: false,
          retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        };
      }

      existing.count += 1;
      return { ok: true, retryAfterSec: 0 };
    }

    if (existing) this.buckets.delete(clientKey);

    if (this.buckets.size >= this.maxClients) {
      for (const [key, bucket] of this.buckets) {
        if (bucket.resetAt <= now) this.buckets.delete(key);
      }
    }

    if (this.buckets.size >= this.maxClients) {
      let earliestResetAt = Number.POSITIVE_INFINITY;
      for (const bucket of this.buckets.values()) {
        earliestResetAt = Math.min(earliestResetAt, bucket.resetAt);
      }
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((earliestResetAt - now) / 1000)),
      };
    }

    this.buckets.set(clientKey, { count: 1, resetAt: now + this.windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
}
