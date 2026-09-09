import type { MiddlewareFn } from 'grammy';
import type { AdminService } from '../../services/admin.service.js';
import type { BotContext } from '../../types/context.types.js';
import { NotAuthorizedError, NotSuperadminError } from '../../utils/errors.util.js';

/**
 * Guards admin-only routes (CLAUDE.md §7).
 *
 * The service is passed in rather than imported, so the check can be tested
 * without an environment or a database and so no handler is tempted to decide
 * for itself who counts as an admin.
 *
 * These throw instead of replying: the error middleware owns every user-facing
 * message, so there is exactly one place that decides what a rejection says.
 */
export function requireAdmin(adminService: AdminService): MiddlewareFn<BotContext> {
  return async (ctx, next) => {
    const telegramId = ctx.from?.id;

    // Channel posts and some service updates carry no sender. Absent identity is
    // treated as "not an admin" rather than being allowed through.
    if (!(await adminService.isAdmin(telegramId))) {
      throw new NotAuthorizedError(telegramId ?? 0);
    }

    await next();
  };
}

/** Guards the routes only the superadmin may reach: appointing and deleting. */
export function requireSuperadmin(adminService: AdminService): MiddlewareFn<BotContext> {
  return async (ctx, next) => {
    const telegramId = ctx.from?.id;

    if (!adminService.isSuperadmin(telegramId)) {
      throw new NotSuperadminError(telegramId ?? 0);
    }

    await next();
  };
}

/**
 * True when this update came from an admin or the superadmin.
 *
 * For branching, not for guarding — a route that must be refused out loud uses
 * {@link requireAdmin} so the caller is told why.
 */
export async function isAdminUser(ctx: BotContext, adminService: AdminService): Promise<boolean> {
  return await adminService.isAdmin(ctx.from?.id);
}
