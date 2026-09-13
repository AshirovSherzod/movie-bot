import { Composer } from 'grammy';
import type { AdminService } from '../../../services/admin.service.js';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { CAPTION_FORMAT_HELP } from '../../../utils/errors.util.js';
import { isAdminUser, requireAdmin, requireSuperadmin } from '../../middlewares/auth.middleware.js';
import { createCreateMovieHandler } from './create-movie.handler.js';
import { createDeleteMovieHandler } from './delete-movie.handler.js';
import { createListMoviesHandlers } from './list-movies.handler.js';
import { createManageAdminsHandlers } from './manage-admins.handler.js';
import { createReadMovieHandler } from './read-movie.handler.js';
import { createUpdateMovieHandler } from './update-movie.handler.js';

const ADMIN_HELP = [
  '🛠 Admin buyruqlari',
  '',
  '/list — kinolar ro‘yxati',
  '/get <kod> — bitta kino',
  '/edit <kod> <maydon> <qiymat> — tahrirlash',
  '/upload — yuklash formati',
].join('\n');

const SUPERADMIN_HELP = [
  ADMIN_HELP,
  '',
  '👑 Faqat bosh administrator:',
  '/delete <kod> — o‘chirish',
  '/admins — adminlarni boshqarish',
].join('\n');

/**
 * Admin-only routes (CLAUDE.md §7).
 *
 * Two levels of guard. Uploading, listing and editing are open to any appointed
 * admin; deleting and appointing are the superadmin's alone, because both are
 * irreversible in a way editing is not — a deleted movie loses its file, and an
 * appointment hands out those same powers.
 *
 * Each command carries its own guard rather than the whole composer being
 * wrapped: a non-admin typing /list should be told it is not for them, and must
 * still fall through to the user routes for everything else.
 *
 * A plain video is filtered on identity instead of guarded, because a user who
 * mis-sends a video should be ignored rather than told off.
 */
export function createAdminHandlers(
  adminService: AdminService,
  movieService: MovieService,
): Composer<BotContext> {
  const composer = new Composer<BotContext>();
  const admin = requireAdmin(adminService);
  const superadmin = requireSuperadmin(adminService);

  // Registered first so its two-step appoint flow can claim the message that
  // follows the button before the movie routes see it.
  composer.use(createManageAdminsHandlers(adminService));

  composer.command('admin', admin, async (ctx) => {
    const help = adminService.isSuperadmin(ctx.from?.id) ? SUPERADMIN_HELP : ADMIN_HELP;
    await ctx.reply(help);
  });

  composer.command('upload', admin, async (ctx) => {
    await ctx.reply(CAPTION_FORMAT_HELP);
  });

  // Owns both /list and its paging buttons, so the command and the callback
  // stay guarded and rendered the same way.
  composer.use(createListMoviesHandlers(movieService, adminService));
  composer.command('get', admin, createReadMovieHandler(movieService));
  composer.command('edit', admin, createUpdateMovieHandler(movieService));
  composer.command('delete', superadmin, createDeleteMovieHandler(movieService));

  composer
    .on('message:video')
    .filter((ctx) => isAdminUser(ctx, adminService))
    .use(createCreateMovieHandler(movieService));

  return composer;
}
