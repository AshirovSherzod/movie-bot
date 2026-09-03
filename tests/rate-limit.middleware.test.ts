import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_LOOKUPS_PER_WINDOW,
  RATE_LIMIT_WINDOW_MS,
  createRateLimiter,
} from '../src/bot/middlewares/rate-limit.middleware.js';
import { RateLimitedError } from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { fakeContext } from './helpers/fake-context.js';

describe('rate limiter', () => {
  let clock: number;
  const now = (): number => clock;

  beforeEach(() => {
    clock = 1_000_000;
  });

  /** Runs the middleware once for a user, reporting what happened. */
  async function attempt(
    limiter: ReturnType<typeof createRateLimiter>,
    telegramId: number,
  ): Promise<'passed' | 'dropped' | 'thrown'> {
    const next = vi.fn((): Promise<void> => Promise.resolve());
    const { ctx } = fakeContext({ telegramId });

    try {
      await limiter(ctx, next);
    } catch (error) {
      if (error instanceof RateLimitedError) return 'thrown';
      throw error;
    }

    return next.mock.calls.length > 0 ? 'passed' : 'dropped';
  }

  it('lets requests through up to the limit', async () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000, now });

    expect(await attempt(limiter, 1)).toBe('passed');
    expect(await attempt(limiter, 1)).toBe('passed');
    expect(await attempt(limiter, 1)).toBe('passed');
  });

  it('throws once the limit is exceeded', async () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now });
    await attempt(limiter, 1);
    await attempt(limiter, 1);

    expect(await attempt(limiter, 1)).toBe('thrown');
  });

  it('stays silent on repeat offences instead of replying every time', async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now });
    await attempt(limiter, 1);

    expect(await attempt(limiter, 1)).toBe('thrown');
    expect(await attempt(limiter, 1)).toBe('dropped');
    expect(await attempt(limiter, 1)).toBe('dropped');
  });

  it('never calls next once a user is limited', async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now });
    const next = vi.fn((): Promise<void> => Promise.resolve());
    const { ctx } = fakeContext({ telegramId: 7 });

    await limiter(ctx, next);
    await captureError(() => limiter(ctx, next));
    await captureError(() => limiter(ctx, next));

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('tracks users independently', async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now });
    await attempt(limiter, 1);

    expect(await attempt(limiter, 1)).toBe('thrown');
    expect(await attempt(limiter, 2)).toBe('passed');
  });

  it('allows requests again once the window slides past', async () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now });
    await attempt(limiter, 1);
    await attempt(limiter, 1);
    expect(await attempt(limiter, 1)).toBe('thrown');

    clock += 1001;

    expect(await attempt(limiter, 1)).toBe('passed');
  });

  it('slides rather than resetting in fixed blocks', async () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now });
    await attempt(limiter, 1);
    clock += 900;
    await attempt(limiter, 1);

    // The first hit is still inside the window, so a third is refused.
    expect(await attempt(limiter, 1)).toBe('thrown');

    // Once only the first hit ages out, one slot frees up — not the whole budget.
    clock += 200;
    expect(await attempt(limiter, 1)).toBe('passed');
    expect(await attempt(limiter, 1)).toBe('thrown');
  });

  it('reports how long the user must wait', async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now });
    const { ctx } = fakeContext({ telegramId: 1 });
    const next = (): Promise<void> => Promise.resolve();
    await limiter(ctx, next);

    clock += 400;
    const error = await captureError(() => limiter(ctx, next));

    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAfterMs).toBe(600);
  });

  it('lets updates without a sender through untouched', async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now });
    const next = vi.fn((): Promise<void> => Promise.resolve());
    const { ctx } = fakeContext({ telegramId: undefined });

    await limiter(ctx, next);
    await limiter(ctx, next);

    expect(next).toHaveBeenCalledTimes(2);
  });

  it('defaults to the values CLAUDE.md §7 relies on', async () => {
    const limiter = createRateLimiter({ now });

    for (let i = 0; i < MAX_LOOKUPS_PER_WINDOW; i += 1) {
      expect(await attempt(limiter, 1)).toBe('passed');
    }
    expect(await attempt(limiter, 1)).toBe('thrown');

    clock += RATE_LIMIT_WINDOW_MS + 1;
    expect(await attempt(limiter, 1)).toBe('passed');
  });

  it('caps a brute-force run far below the code space', async () => {
    const limiter = createRateLimiter({ now });
    let allowed = 0;

    // One hour of continuous guessing.
    for (let minute = 0; minute < 60; minute += 1) {
      for (let i = 0; i < 50; i += 1) {
        if ((await attempt(limiter, 99)) === 'passed') allowed += 1;
      }
      clock += RATE_LIMIT_WINDOW_MS;
    }

    expect(allowed).toBe(60 * MAX_LOOKUPS_PER_WINDOW);
    // 600 guesses against a million codes.
    expect(allowed / 1_000_000).toBeLessThan(0.001);
  });
});
