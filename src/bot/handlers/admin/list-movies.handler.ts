import type { CommandContext } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCommandError } from '../../../utils/errors.util.js';
import { formatMovieList } from '../../../utils/format.util.js';

const USAGE = 'Ishlatilishi: /list yoki /list 2';

/**
 * Lists stored movies, newest first (CLAUDE.md §1).
 *
 * The page number is the only argument and defaults to 1, so the common case is
 * a bare /list. Pagination arithmetic belongs to the service; this handler only
 * decides which page was asked for.
 */
export function createListMoviesHandler(movieService: MovieService) {
  return async (ctx: CommandContext<BotContext>): Promise<void> => {
    const raw = ctx.match.trim();
    const page = raw === '' ? 1 : Number(raw);

    if (!Number.isInteger(page) || page < 1) {
      throw new InvalidCommandError('Sahifa raqami musbat butun son bo‘lishi kerak.', USAGE);
    }

    const result = await movieService.listMovies({ page });

    await ctx.reply(formatMovieList(result), { parse_mode: 'HTML' });
  };
}
