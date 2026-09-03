import { Composer } from 'grammy';
import type { BotContext } from '../../../types/context.types.js';
import { isAdmin, requireAdmin } from '../../middlewares/auth.middleware.js';
import { createMovieHandler } from './create-movie.handler.js';

/**
 * Admin-only routes (CLAUDE.md §7).
 *
 * Explicit commands go through requireAdmin, so a non-admin who types /upload
 * is told it is not for them. A plain video is filtered instead: a user who
 * mis-sends a video should be ignored, not accused of anything.
 */
export function createAdminHandlers(adminIds: ReadonlySet<number>): Composer<BotContext> {
  const composer = new Composer<BotContext>();

  composer.command('upload', requireAdmin(adminIds), createMovieHandler);

  composer
    .on('message:video')
    .filter((ctx) => isAdmin(ctx, adminIds))
    .use(createMovieHandler);

  return composer;
}
