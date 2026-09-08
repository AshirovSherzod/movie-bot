import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isAdminUser,
  requireAdmin,
  requireSuperadmin,
} from '../src/bot/middlewares/auth.middleware.js';
import { errorMiddleware } from '../src/bot/middlewares/error.middleware.js';
import { AdminService } from '../src/services/admin.service.js';
import {
  AppError,
  MovieNotFoundError,
  NotAuthorizedError,
  NotSuperadminError,
} from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { fakeContext } from './helpers/fake-context.js';
import { InMemoryAdminRepository } from './helpers/in-memory-admin.repository.js';

const SUPERADMIN = 111;
const APPOINTED = 222;
const STRANGER = 999;

const noop = (): Promise<void> => Promise.resolve();

describe('auth middleware', () => {
  let adminService: AdminService;

  beforeEach(async () => {
    const repository = new InMemoryAdminRepository();
    adminService = new AdminService(repository, SUPERADMIN);
    await adminService.addAdmin({ telegramId: APPOINTED, name: 'Aziz', by: SUPERADMIN });
  });

  describe('requireAdmin', () => {
    it('lets an appointed admin through', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: APPOINTED });

      await requireAdmin(adminService)(ctx, next);

      expect(next).toHaveBeenCalledOnce();
    });

    it('lets the superadmin through — it outranks an admin', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: SUPERADMIN });

      await requireAdmin(adminService)(ctx, next);

      expect(next).toHaveBeenCalledOnce();
    });

    it('rejects a stranger', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: STRANGER });

      await expect(requireAdmin(adminService)(ctx, next)).rejects.toThrow(NotAuthorizedError);
      expect(next).not.toHaveBeenCalled();
    });

    it('treats an update with no sender as not an admin', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: undefined });

      await expect(requireAdmin(adminService)(ctx, next)).rejects.toThrow(NotAuthorizedError);
      expect(next).not.toHaveBeenCalled();
    });

    it('rejects someone who has just been removed', async () => {
      await adminService.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: APPOINTED });

      await expect(requireAdmin(adminService)(ctx, next)).rejects.toThrow(NotAuthorizedError);
      expect(next).not.toHaveBeenCalled();
    });

    it('does not leak the telegram id into the user-facing message', async () => {
      const { ctx } = fakeContext({ telegramId: 987_654_321 });

      const error = await captureError(() => requireAdmin(adminService)(ctx, vi.fn(noop)));

      expect(error).toBeInstanceOf(NotAuthorizedError);
      expect((error as NotAuthorizedError).userMessage).not.toContain('987654321');
    });
  });

  describe('requireSuperadmin', () => {
    it('lets the superadmin through', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: SUPERADMIN });

      await requireSuperadmin(adminService)(ctx, next);

      expect(next).toHaveBeenCalledOnce();
    });

    it('rejects an appointed admin — deleting and appointing are not theirs', async () => {
      const next = vi.fn(noop);
      const { ctx } = fakeContext({ telegramId: APPOINTED });

      await expect(requireSuperadmin(adminService)(ctx, next)).rejects.toThrow(NotSuperadminError);
      expect(next).not.toHaveBeenCalled();
    });

    it('rejects a stranger and an update with no sender', async () => {
      for (const telegramId of [STRANGER, undefined]) {
        const { ctx } = fakeContext({ telegramId });

        await expect(requireSuperadmin(adminService)(ctx, vi.fn(noop))).rejects.toThrow(
          NotSuperadminError,
        );
      }
    });
  });

  describe('isAdminUser', () => {
    it('distinguishes admins from everyone else', async () => {
      expect(await isAdminUser(fakeContext({ telegramId: APPOINTED }).ctx, adminService)).toBe(
        true,
      );
      expect(await isAdminUser(fakeContext({ telegramId: SUPERADMIN }).ctx, adminService)).toBe(
        true,
      );
      expect(await isAdminUser(fakeContext({ telegramId: STRANGER }).ctx, adminService)).toBe(
        false,
      );
      expect(await isAdminUser(fakeContext({ telegramId: undefined }).ctx, adminService)).toBe(
        false,
      );
    });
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
    const failing = (): Promise<void> => Promise.reject(new MovieNotFoundError('42'));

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
    const failing = (): Promise<void> => Promise.reject(new MovieNotFoundError('42'));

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
