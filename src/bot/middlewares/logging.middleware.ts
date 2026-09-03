import type { MiddlewareFn } from 'grammy';
import { logger } from '../../config/logger.js';
import type { BotContext } from '../../types/context.types.js';

/**
 * Request logging (CLAUDE.md §2).
 *
 * CLAUDE.md §7 forbids logging raw admin ids at info level, so the identifying
 * fields sit at debug and the info line carries only the update id, the kind of
 * update and how long it took. That is enough to spot a slow or failing route
 * without writing a record of who watched what.
 *
 * Message text is never logged: a user's message is usually a movie code, and
 * codes are the only thing protecting a movie.
 */
export const loggingMiddleware: MiddlewareFn<BotContext> = async (ctx, next) => {
  const startedAt = Date.now();
  const updateId = ctx.update.update_id;
  const kind = describe(ctx);

  logger.debug({ updateId, kind, telegramId: ctx.from?.id }, 'update received');

  try {
    await next();
  } finally {
    logger.info({ updateId, kind, durationMs: Date.now() - startedAt }, 'update handled');
  }
};

/** A coarse label for the update — never its content. */
function describe(ctx: BotContext): string {
  if (ctx.message?.video !== undefined) return 'video';
  if (ctx.message?.text?.startsWith('/') === true) return 'command';
  if (ctx.message?.text !== undefined) return 'text';
  if (ctx.callbackQuery !== undefined) return 'callback';
  return 'other';
}
