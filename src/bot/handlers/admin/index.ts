import { Composer } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { CAPTION_FORMAT_HELP } from '../../../utils/errors.util.js';
import { isAdmin, requireAdmin } from '../../middlewares/auth.middleware.js';
import { createCreateMovieHandler } from './create-movie.handler.js';
import { createDeleteMovieHandler } from './delete-movie.handler.js';
import { createListMoviesHandler } from './list-movies.handler.js';
import { createReadMovieHandler } from './read-movie.handler.js';
import { createUpdateMovieHandler } from './update-movie.handler.js';

const ADMIN_HELP = [
  '🛠 Admin buyruqlari',
  '',
  '/list — kinolar ro‘yxati',
  '/get <kod> — bitta kino',
  '/edit <kod> <maydon> <qiymat> — tahrirlash',
  '/delete <kod> — o‘chirish',
  '/upload — yuklash formati',
].join('\n');

/**
 * Admin-only routes (CLAUDE.md §7).
 *
 * Every command is wrapped in requireAdmin individually rather than the whole
 * composer being guarded: a non-admin typing /list should be told it is not for
 * them, but must still fall through to the user routes for everything else.
 *
 * A video is filtered on admin identity instead, because a user who mis-sends a
 * video should be ignored rather than told off.
 */
export function createAdminHandlers(
  adminIds: ReadonlySet<number>,
  movieService: MovieService,
): Composer<BotContext> {
  const composer = new Composer<BotContext>();
  const admin = requireAdmin(adminIds);

  composer.command('admin', admin, async (ctx) => {
    await ctx.reply(ADMIN_HELP);
  });

  composer.command('upload', admin, async (ctx) => {
    await ctx.reply(CAPTION_FORMAT_HELP);
  });

  composer.command('list', admin, createListMoviesHandler(movieService));
  composer.command('get', admin, createReadMovieHandler(movieService));
  composer.command('edit', admin, createUpdateMovieHandler(movieService));
  composer.command('delete', admin, createDeleteMovieHandler(movieService));

  composer
    .on('message:video')
    .filter((ctx) => isAdmin(ctx, adminIds))
    .use(createCreateMovieHandler(movieService));

  return composer;
}
