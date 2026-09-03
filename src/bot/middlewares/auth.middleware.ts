import type { MiddlewareFn } from 'grammy';
import type { BotContext } from '../../types/context.types.js';
import { NotAuthorizedError } from '../../utils/errors.util.js';

/**
 * Guards admin-only routes (CLAUDE.md §7).
 *
 * The set of admin ids is passed in rather than imported from config, so the
 * check can be tested without an environment and so no handler is tempted to
 * read `ADMIN_IDS` for itself.
 *
 * Throws instead of replying: the error middleware owns every user-facing
 * message, so there is exactly one place that decides what a rejection says.
 */
export function requireAdmin(adminIds: ReadonlySet<number>): MiddlewareFn<BotContext> {
  return async (ctx, next) => {
    const telegramId = ctx.from?.id;

    // Channel posts and some service updates carry no sender. Absent identity is
    // treated as "not an admin" rather than being allowed through.
    if (telegramId === undefined || !adminIds.has(telegramId)) {
      throw new NotAuthorizedError(telegramId ?? 0);
    }

    await next();
  };
}

/** True when this update came from an admin. For branching, not for guarding. */
export function isAdmin(ctx: BotContext, adminIds: ReadonlySet<number>): boolean {
  const telegramId = ctx.from?.id;
  return telegramId !== undefined && adminIds.has(telegramId);
}
