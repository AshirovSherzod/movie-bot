import type { MiddlewareFn } from 'grammy';
import type { BotContext } from '../../../types/context.types.js';
import { UPLOAD_MOVIE_CONVERSATION } from '../../conversations/upload-movie.conversation.js';

/**
 * Starts the upload flow (CLAUDE.md §8: a handler translates an update into one
 * call). All the actual steps live in the conversation.
 *
 * Two entry points reach this: the /upload command, and an admin simply sending
 * a video. The second is the common case — the conversation picks the file id
 * straight off the entering update, so the admin is not asked for it twice.
 */
export const createMovieHandler: MiddlewareFn<BotContext> = async (ctx) => {
  await ctx.conversation.enter(UPLOAD_MOVIE_CONVERSATION);
};
