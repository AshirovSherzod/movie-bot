import type { MiddlewareFn } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCodeError } from '../../../utils/errors.util.js';
import { formatMovieCaption } from '../../../utils/format.util.js';
import { movieCodeSchema } from '../../../utils/validation.util.js';

/**
 * Turns a six-digit code into the movie video.
 *
 * The handler validates, calls one service method and formats one reply
 * (CLAUDE.md §8). It never decides what "not found" means — the service throws
 * MovieNotFoundError and the error middleware answers.
 *
 * The service is injected, so this can be tested without a database.
 */
export function createLookupMovieHandler(movieService: MovieService): MiddlewareFn<BotContext> {
  return async (ctx) => {
    const parsed = movieCodeSchema.safeParse(ctx.message?.text ?? '');
    if (!parsed.success) {
      // Thrown rather than replied, so every user-facing message stays in the
      // error middleware — and so the raw input is never echoed back.
      throw new InvalidCodeError(
        `Rejected lookup input of length ${String(ctx.message?.text?.length ?? 0)}`,
      );
    }

    const movie = await movieService.getMovieByCode(parsed.data);

    // The file id points at a video already stored on Telegram's servers, so
    // this sends a reference — the bot never downloads or re-uploads the file.
    await ctx.replyWithVideo(movie.fileId, {
      caption: formatMovieCaption(movie),
      parse_mode: 'HTML',
    });
  };
}
