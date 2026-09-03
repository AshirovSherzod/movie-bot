import type { CommandContext } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCommandError } from '../../../utils/errors.util.js';
import { escapeHtml } from '../../../utils/format.util.js';
import { movieCodeSchema } from '../../../utils/validation.util.js';

const USAGE = 'Ishlatilishi: /delete 123456';

/**
 * Removes a movie and frees its code.
 *
 * The movie is read before it is deleted so the reply can name what went, not
 * just confirm that something did. There is no confirmation step: the admin has
 * typed the exact six-digit code, and echoing the title makes a wrong code
 * obvious immediately.
 *
 * A second delete of the same code reports not-found rather than succeeding
 * quietly, which is what makes a mistyped code visible at all.
 */
export function createDeleteMovieHandler(movieService: MovieService) {
  return async (ctx: CommandContext<BotContext>): Promise<void> => {
    const parsed = movieCodeSchema.safeParse(ctx.match);
    if (!parsed.success) {
      throw new InvalidCommandError('Kod 6 ta raqamdan iborat bo‘lishi kerak.', USAGE);
    }

    const movie = await movieService.getMovieByCode(parsed.data);
    await movieService.deleteMovie(parsed.data);

    await ctx.reply(
      `🗑 O‘chirildi: <b>${escapeHtml(movie.title)}</b> (<code>${escapeHtml(movie.code)}</code>)`,
      { parse_mode: 'HTML' },
    );
  };
}
