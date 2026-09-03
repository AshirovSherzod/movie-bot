import { describe, expect, it, vi } from 'vitest';
import { isAdmin, requireAdmin } from '../src/bot/middlewares/auth.middleware.js';
import { errorMiddleware } from '../src/bot/middlewares/error.middleware.js';
import { AppError, MovieNotFoundError, NotAuthorizedError } from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { fakeContext } from './helpers/fake-context.js';

const admins: ReadonlySet<number> = new Set([111, 222]);
const noop = (): Promise<void> => Promise.resolve();

describe('requireAdmin', () => {
  it('lets an admin through', async () => {
    const next = vi.fn(noop);
    const { ctx } = fakeContext({ telegramId: 111 });

    await requireAdmin(admins)(ctx, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it('rejects a non-admin', async () => {
    const next = vi.fn(noop);
    const { ctx } = fakeContext({ telegramId: 999 });

    await expect(requireAdmin(admins)(ctx, next)).rejects.toThrow(NotAuthorizedError);
    expect(next).not.toHaveBeenCalled();
  });

  it('treats an update with no sender as not an admin', async () => {
    const next = vi.fn(noop);
    const { ctx } = fakeContext({ telegramId: undefined });

    await expect(requireAdmin(admins)(ctx, next)).rejects.toThrow(NotAuthorizedError);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects when the admin set is empty', async () => {
    const { ctx } = fakeContext({ telegramId: 111 });

    await expect(requireAdmin(new Set())(ctx, vi.fn(noop))).rejects.toThrow(NotAuthorizedError);
  });

  it('does not leak the telegram id into the user-facing message', async () => {
    const { ctx } = fakeContext({ telegramId: 987_654_321 });

    const error = await captureError(() => requireAdmin(admins)(ctx, vi.fn(noop)));

    expect(error).toBeInstanceOf(NotAuthorizedError);
    expect((error as NotAuthorizedError).userMessage).not.toContain('987654321');
  });
});

describe('isAdmin', () => {
  it('distinguishes admins from everyone else', () => {
    expect(isAdmin(fakeContext({ telegramId: 222 }).ctx, admins)).toBe(true);
    expect(isAdmin(fakeContext({ telegramId: 333 }).ctx, admins)).toBe(false);
    expect(isAdmin(fakeContext({ telegramId: undefined }).ctx, admins)).toBe(false);
  });
});

describe('errorMiddleware', () => {
  it('passes through when nothing fails', async () => {
    const { ctx, replies } = fakeContext();

    await errorMiddleware(ctx, vi.fn(noop));

    expect(replies).toEqual([]);
  });

  it('answers a domain error with its own message', async () => {
    const { ctx, replies } = fakeContext();
    const failing = (): Promise<void> => Promise.reject(new MovieNotFoundError('123456'));

    await errorMiddleware(ctx, failing);

    expect(replies).toHaveLength(1);
    expect(replies[0]).toContain('topilmadi');
  });

  it('never exposes internal detail from a bug', async () => {
    const { ctx, replies } = fakeContext();
    const failing = (): Promise<void> =>
      Promise.reject(
        new TypeError('cannot read property id of undefined at /app/src/secret.ts:42'),
      );

    await errorMiddleware(ctx, failing);

    expect(replies[0]).not.toContain('secret.ts');
    expect(replies[0]).not.toContain('cannot read property');
  });

  it('swallows every error so one update cannot stop the bot', async () => {
    const { ctx } = fakeContext();
    const failing = (): Promise<void> => Promise.reject(new Error('boom'));

    await expect(errorMiddleware(ctx, failing)).resolves.toBeUndefined();
  });

  it('does not rethrow when the reply itself fails', async () => {
    const { ctx } = fakeContext({ replyFails: true });
    const failing = (): Promise<void> => Promise.reject(new MovieNotFoundError('123456'));

    await expect(errorMiddleware(ctx, failing)).resolves.toBeUndefined();
  });

  it('handles every AppError subclass the same way', async () => {
    class CustomError extends AppError {
      readonly userMessage = 'maxsus xabar';
      constructor() {
        super('internal detail');
      }
    }

    const { ctx, replies } = fakeContext();
    await errorMiddleware(ctx, () => Promise.reject(new CustomError()));

    expect(replies[0]).toBe('maxsus xabar');
  });
});
