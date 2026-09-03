import type { MiddlewareFn } from 'grammy';
import { logger } from '../../config/logger.js';
import type { BotContext } from '../../types/context.types.js';
import { AppError } from '../../utils/errors.util.js';

/** Shown when something failed that the user cannot act on. */
const GENERIC_FAILURE = 'Kutilmagan xatolik yuz berdi. Birozdan so‘ng urinib ko‘ring.';

/**
 * The single error boundary for the whole bot (CLAUDE.md §8).
 *
 * Registered before every other middleware, so anything thrown downstream —
 * in a middleware, a handler or a service — lands here instead of in scattered
 * try/catch blocks with duplicated reply logic.
 *
 * Domain errors carry the text the user should see. Anything else is a bug:
 * it is logged in full and answered with a generic message, so internal detail
 * never reaches Telegram.
 */
export const errorMiddleware: MiddlewareFn<BotContext> = async (ctx, next) => {
  try {
    await next();
  } catch (error) {
    const updateId = ctx.update.update_id;

    if (error instanceof AppError) {
      logger.warn({ err: error, updateId }, 'domain error');
      await reply(ctx, error.userMessage);
      return;
    }

    logger.error({ err: error, updateId }, 'unhandled error');
    await reply(ctx, GENERIC_FAILURE);
  }
};

/**
 * Replying can itself fail — the user may have blocked the bot, or Telegram may
 * be rejecting the request. A failure here must not mask the original error, so
 * it is logged and swallowed.
 */
async function reply(ctx: BotContext, text: string): Promise<void> {
  try {
    await ctx.reply(text);
  } catch (replyError) {
    logger.warn({ err: replyError }, 'could not deliver error reply');
  }
}
