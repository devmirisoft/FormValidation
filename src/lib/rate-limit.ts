export type RateLimitResult = {
  allowed: boolean;
  /** Milliseconds until the current window resets (0 if no hits recorded). */
  retryAfterMs: number;
};

/** Fixed-window limiter. A Redis version maps onto INCR + PEXPIRE / PTTL / DEL. */
export interface RateLimiter {
  /** Records a hit; allowed while hits in the window <= limit. */
  hit(key: string): Promise<RateLimitResult>;
  /** Reads without recording; allowed while hits in the window < limit. */
  check(key: string): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

type Entry = { count: number; resetAt: number };

// ponytail: per-process memory; with more than one server instance, swap in a Redis-backed RateLimiter.
const stores = ((globalThis as { __rateLimitStores?: Map<string, Map<string, Entry>> }).__rateLimitStores ??=
  new Map());

export function createMemoryRateLimiter(name: string, opts: { limit: number; windowMs: number }): RateLimiter {
  let store = stores.get(name);
  if (!store) stores.set(name, (store = new Map()));
  const s = store;

  const live = (key: string, now: number) => {
    const e = s.get(key);
    if (e && e.resetAt <= now) {
      s.delete(key);
      return undefined;
    }
    return e;
  };

  return {
    async hit(key) {
      const now = Date.now();
      if (s.size > 10_000) for (const [k, e] of s) if (e.resetAt <= now) s.delete(k);
      const e = live(key, now) ?? { count: 0, resetAt: now + opts.windowMs };
      e.count++;
      s.set(key, e);
      return { allowed: e.count <= opts.limit, retryAfterMs: e.resetAt - now };
    },
    async check(key) {
      const now = Date.now();
      const e = live(key, now);
      return { allowed: !e || e.count < opts.limit, retryAfterMs: e ? e.resetAt - now : 0 };
    },
    async reset(key) {
      s.delete(key);
    },
  };
}

/** 5 failed logins per (identifier + IP) per 15 minutes. */
export const loginLimiter = createMemoryRateLimiter("login", { limit: 5, windowMs: 15 * 60 * 1000 });
/** 3 reset requests per identifier per hour. */
export const resetRequestLimiter = createMemoryRateLimiter("reset", { limit: 3, windowMs: 60 * 60 * 1000 });
