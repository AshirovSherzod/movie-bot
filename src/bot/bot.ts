import { conversations, createConversation } from '@grammyjs/conversations';
import { Bot } from 'grammy';
import type { MovieService } from '../services/movie.service.js';
import type { BotContext } from '../types/context.types.js';
import {
  UPLOAD_MOVIE_CONVERSATION,
  createUploadMovieConversation,
} from './conversations/upload-movie.conversation.js';
import { createAdminHandlers } from './handlers/admin/index.js';
import { createUserHandlers } from './handlers/user/index.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import { loggingMiddleware } from './middlewares/logging.middleware.js';

export interface BotDependencies {
  readonly token: string;
  readonly adminIds: ReadonlySet<number>;
  readonly movieService: MovieService;
}

/**
 * Builds the bot and wires the middleware stack.
 *
 * Order is the whole point of this file:
 *
 * 1. error   — outermost, so it catches everything thrown below it
 * 2. logging — inside error, so a failed update is still timed and recorded
 * 3. conversations — must run before any handler that enters one
 * 4. admin   — before the user routes, so an admin's video starts an upload
 *              instead of being read as a code attempt
 * 5. user    — the catch-all text route, rate limited
 *
 * Dependencies are passed in rather than imported, so a test can build a bot
 * with an in-memory repository behind the service (CLAUDE.md §4).
 */
export function createBot(deps: BotDependencies): Bot<BotContext> {
  const bot = new Bot<BotContext>(deps.token);

  bot.use(errorMiddleware);
  bot.use(loggingMiddleware);

  bot.use(conversations());
  bot.use(
    createConversation(createUploadMovieConversation(deps.movieService), UPLOAD_MOVIE_CONVERSATION),
  );

  bot.use(createAdminHandlers(deps.adminIds));
  bot.use(createUserHandlers(deps.movieService));

  return bot;
}
