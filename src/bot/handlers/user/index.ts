import { Composer } from 'grammy';
import type { AdminService } from '../../../services/admin.service.js';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js';
import { createLookupMovieHandler } from './lookup-movie.handler.js';
import { startHandler } from './start.handler.js';

/**
 * Routes available to everyone.
 *
 * The rate limiter is attached to the lookup route only, not to the whole bot:
 * CLAUDE.md §7 asks for code lookups to be limited, and throttling /start would
 * do nothing for security while making the bot feel broken.
 */
export function createUserHandlers(
  movieService: MovieService,
  adminService: AdminService,
): Composer<BotContext> {
  const composer = new Composer<BotContext>();

  composer.command('start', startHandler);
  composer.command('help', startHandler);

  // Anything else that is plain text is treated as a code attempt. Commands are
  // excluded so an unknown /command is not reported as a malformed code.
  composer
    .on('message:text')
    .filter((ctx) => !ctx.message.text.startsWith('/'))
    .use(createRateLimiter(), createLookupMovieHandler(movieService, adminService));

  return composer;
}
