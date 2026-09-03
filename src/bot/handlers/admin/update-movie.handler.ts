import type { CommandContext } from 'grammy';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import type { MovieUpdate } from '../../../types/movie.types.js';
import { InvalidCommandError } from '../../../utils/errors.util.js';
import { formatMovieDetail } from '../../../utils/format.util.js';
import {
  firstError,
  movieDescriptionSchema,
  movieRatingSchema,
  movieTitleSchema,
} from '../../../utils/validation.util.js';
import { movieCodeSchema } from '../../../utils/validation.util.js';

const USAGE = [
  'Ishlatilishi: /edit <kod> <maydon> <qiymat>',
  '',
  'Maydonlar: nomi, reyting, tavsif',
  '',
  'Misollar:',
  '/edit 123456 nomi Interstellar',
  '/edit 123456 reyting 8.6',
  '/edit 123456 tavsif -   (maydonni tozalaydi)',
].join('\n');

/** Value that clears an optional field, since an empty argument cannot be typed. */
const CLEAR = '-';

/**
 * Field aliases. The Uzbek names are what an admin actually types; the English
 * ones are accepted because they match the schema and cost nothing.
 */
const FIELDS = {
  nomi: 'title',
  title: 'title',
  reyting: 'rating',
  rating: 'rating',
  tavsif: 'description',
  description: 'description',
} as const satisfies Record<string, keyof MovieUpdate>;

type FieldAlias = keyof typeof FIELDS;

function isFieldAlias(value: string): value is FieldAlias {
  return Object.hasOwn(FIELDS, value);
}

/**
 * Edits a single field on one movie.
 *
 * One field per command rather than a form: an admin usually fixes one typo,
 * and a partial patch keeps the other fields untouched by construction.
 *
 * The code itself is not editable — users already hold it, so changing it would
 * break every link that has been shared.
 */
export function createUpdateMovieHandler(movieService: MovieService) {
  return async (ctx: CommandContext<BotContext>): Promise<void> => {
    const [rawCode, rawField, ...valueParts] = ctx.match.trim().split(/\s+/);

    const code = movieCodeSchema.safeParse(rawCode ?? '');
    if (!code.success) {
      throw new InvalidCommandError('Kod 6 ta raqamdan iborat bo‘lishi kerak.', USAGE);
    }

    const field = (rawField ?? '').toLowerCase();
    if (!isFieldAlias(field)) {
      throw new InvalidCommandError(`Noma'lum maydon: ${field === '' ? '(yo‘q)' : field}`, USAGE);
    }

    // Re-joined rather than taken as one token: titles and descriptions have
    // spaces, and splitting them would silently truncate the value.
    const value = valueParts.join(' ');
    if (value === '') {
      throw new InvalidCommandError('Yangi qiymat ko‘rsatilmagan.', USAGE);
    }

    const patch = buildPatch(FIELDS[field], value);

    const movie = await movieService.updateMovie(code.data, patch);

    await ctx.reply(`✅ Yangilandi\n\n${formatMovieDetail(movie)}`, { parse_mode: 'HTML' });
  };
}

function buildPatch(field: keyof MovieUpdate, value: string): MovieUpdate {
  if (field === 'title') {
    if (value === CLEAR) {
      throw new InvalidCommandError('Nomni tozalab bo‘lmaydi — u majburiy.', USAGE);
    }
    const problem = firstError(movieTitleSchema.safeParse(value));
    if (problem !== null) {
      throw new InvalidCommandError(problem, USAGE);
    }
    return { title: value };
  }

  if (value === CLEAR) {
    return field === 'rating' ? { rating: null } : { description: null };
  }

  const schema = field === 'rating' ? movieRatingSchema : movieDescriptionSchema;
  const problem = firstError(schema.safeParse(value));
  if (problem !== null) {
    throw new InvalidCommandError(problem, USAGE);
  }

  return field === 'rating' ? { rating: value } : { description: value };
}
