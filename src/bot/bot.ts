import { Bot } from 'grammy';
import type { AdminService } from '../services/admin.service.js';
import type { MovieService } from '../services/movie.service.js';
import type { BotContext } from '../types/context.types.js';
import { createAdminHandlers } from './handlers/admin/index.js';
import { createUserHandlers } from './handlers/user/index.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import { loggingMiddleware } from './middlewares/logging.middleware.js';

export interface BotDependencies {
  readonly token: string;
  readonly adminService: AdminService;
  readonly movieService: MovieService;
}

/**
 * Builds the bot and wires the middleware stack.
 *
 * Order is the whole point of this file:
 *
 * 1. error   — outermost, so it catches everything thrown below it
 * 2. logging — inside error, so a failed update is still timed and recorded
 * 3. admin   — before the user routes, so an admin's video is stored instead
 *              of falling through to the catch-all text route
 * 4. user    — /start and the rate-limited code lookup
 *
 * Dependencies are passed in rather than imported, so a test can build a bot
 * with an in-memory repository behind the service (CLAUDE.md §4).
 */
export function createBot(deps: BotDependencies): Bot<BotContext> {
  const bot = new Bot<BotContext>(deps.token);

  bot.use(errorMiddleware);
  bot.use(loggingMiddleware);

  bot.use(createAdminHandlers(deps.adminService, deps.movieService));
  bot.use(createUserHandlers(deps.movieService, deps.adminService));

  return bot;
}
