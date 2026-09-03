import type { CommandContext } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCommandError } from '../../../utils/errors.util.js';
import { formatMovieDetail } from '../../../utils/format.util.js';
import { movieCodeSchema } from '../../../utils/validation.util.js';

const USAGE = 'Ishlatilishi: /get 123456';

/**
 * Shows one movie in full, including the fields the public caption leaves out.
 *
 * "Not found" is left to the service, which raises MovieNotFoundError — the
 * same error a user's failed lookup produces, answered in the same place (§8).
 */
export function createReadMovieHandler(movieService: MovieService) {
  return async (ctx: CommandContext<BotContext>): Promise<void> => {
    const parsed = movieCodeSchema.safeParse(ctx.match);
    if (!parsed.success) {
      throw new InvalidCommandError('Kod 6 ta raqamdan iborat bo‘lishi kerak.', USAGE);
    }

    const movie = await movieService.getMovieByCode(parsed.data);

    await ctx.reply(formatMovieDetail(movie), { parse_mode: 'HTML' });
  };
}
