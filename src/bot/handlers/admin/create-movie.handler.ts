import type { MiddlewareFn } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { parseMovieCaption } from '../../../utils/caption-parser.util.js';
import { InvalidCaptionError } from '../../../utils/errors.util.js';

/**
 * Stores a movie from a single video-with-caption message (CLAUDE.md §1).
 *
 * One message in, one reply out — no multi-step flow. Admins upload films one
 * after another, so a three-question exchange per film was the slow part.
 *
 * Stays thin (§8): parse, one service call, one reply. The caption grammar
 * lives in the parser, and every failure is raised for the error middleware to
 * answer, which is also what keeps the format help in a single place.
 */
export function createCreateMovieHandler(movieService: MovieService): MiddlewareFn<BotContext> {
  return async (ctx) => {
    const fileId = ctx.message?.video?.file_id;
    if (fileId === undefined) {
      throw new InvalidCaptionError('Video topilmadi.');
    }

    const parsed = parseMovieCaption(ctx.message?.caption ?? '');
    if (!parsed.ok) {
      throw new InvalidCaptionError(parsed.problem);
    }

    const movie = await movieService.createMovie({ ...parsed.movie, fileId });

    await ctx.reply(`✅ Yuklandi\n🔑 Kod: <code>${movie.code}</code>`, { parse_mode: 'HTML' });
  };
}
