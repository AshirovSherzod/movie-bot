import { Composer } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { CAPTION_FORMAT_HELP } from '../../../utils/errors.util.js';
import { isAdmin, requireAdmin } from '../../middlewares/auth.middleware.js';
import { createCreateMovieHandler } from './create-movie.handler.js';

/**
 * Admin-only routes (CLAUDE.md §7).
 *
 * /upload only explains the caption layout — there is no flow to start any
 * more, so the command survives as a reminder rather than as an entry point.
 *
 * A video is filtered on admin identity rather than guarded by requireAdmin: a
 * user who mis-sends a video should be ignored, not told off.
 */
export function createAdminHandlers(
  adminIds: ReadonlySet<number>,
  movieService: MovieService,
): Composer<BotContext> {
  const composer = new Composer<BotContext>();

  composer.command('upload', requireAdmin(adminIds), async (ctx) => {
    await ctx.reply(CAPTION_FORMAT_HELP);
  });

  composer
    .on('message:video')
    .filter((ctx) => isAdmin(ctx, adminIds))
    .use(createCreateMovieHandler(movieService));

  return composer;
}
