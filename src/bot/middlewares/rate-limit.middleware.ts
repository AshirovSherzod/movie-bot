import type { MiddlewareFn } from 'grammy';
import type { BotContext } from '../../types/context.types.js';
import { RateLimitedError } from '../../utils/errors.util.js';

/**
 * Movie codes are six digits — a million possibilities, which a script can walk
 * through quickly. CLAUDE.md §7 makes this limit the primary defence, not the
 * code itself, so these numbers are a security control rather than a comfort
 * setting.
 */
export const MAX_LOOKUPS_PER_WINDOW = 10;
export const RATE_LIMIT_WINDOW_MS = 60_000;

/** Above this many tracked users, stale entries are swept out. */
const SWEEP_THRESHOLD = 1_000;

interface UserState {
  /** Timestamps of accepted requests inside the current window. */
  hits: number[];
  /** Whether this user has already been told they are limited. */
  notified: boolean;
}

export interface RateLimiterOptions {
  readonly limit?: number;
  readonly windowMs?: number;
  /** Injectable clock — tests drive time instead of waiting for it. */
  readonly now?: () => number;
}

/**
 * Per-user sliding window limiter.
 *
 * Deliberately in-memory: CLAUDE.md §2 rules out Redis at this scale. The cost
 * is that limits reset when the process restarts, which is acceptable — a
 * restart is not something an attacker can trigger.
 *
 * The first rejection in a window throws, so the user is told once. Further
 * attempts inside the same window are dropped in silence: replying to every one
 * would turn the limiter into an amplifier, and would let an attacker confirm
 * the bot is still listening.
 */
export function createRateLimiter(options: RateLimiterOptions = {}): MiddlewareFn<BotContext> {
  const limit = options.limit ?? MAX_LOOKUPS_PER_WINDOW;
  const windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const now = options.now ?? Date.now;

  const users = new Map<number, UserState>();
  let lastSweep = now();

  function sweep(currentTime: number): void {
    for (const [id, state] of users) {
      const newest = state.hits.at(-1);
      if (newest === undefined || currentTime - newest > windowMs) {
        users.delete(id);
      }
    }
    lastSweep = currentTime;
  }

  return async (ctx, next) => {
    const telegramId = ctx.from?.id;
    if (telegramId === undefined) {
      await next();
      return;
    }

    const currentTime = now();

    // Unbounded growth would be a slow leak on a long-lived worker, but sweeping
    // on every update would be wasteful — so it happens on size, then on age.
    if (users.size > SWEEP_THRESHOLD && currentTime - lastSweep > windowMs) {
      sweep(currentTime);
    }

    const state = users.get(telegramId) ?? { hits: [], notified: false };
    state.hits = state.hits.filter((hit) => currentTime - hit < windowMs);

    if (state.hits.length >= limit) {
      const oldest = state.hits[0] ?? currentTime;
      const alreadyNotified = state.notified;
      state.notified = true;
      users.set(telegramId, state);

      if (alreadyNotified) {
        return;
      }
      throw new RateLimitedError(telegramId, oldest + windowMs - currentTime);
    }

    state.hits.push(currentTime);
    state.notified = false;
    users.set(telegramId, state);

    await next();
  };
}
