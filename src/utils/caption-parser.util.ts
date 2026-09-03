import type { CreateMovieInput } from '../types/movie.types.js';
import {
  firstError,
  movieDescriptionSchema,
  movieRatingSchema,
  movieTitleSchema,
} from './validation.util.js';

/**
 * Parses the caption an admin sends alongside a video (CLAUDE.md §1).
 *
 * Layout:
 *   line 1   title       (required)
 *   line 2   rating      (only when it looks like one)
 *   rest     description (optional)
 *
 * The rating line is detected rather than required, because most captions have
 * no rating and forcing a placeholder line would be worse than guessing. The
 * pattern is deliberately narrow — a bare number, optionally with one decimal
 * and an "/10" — so an ordinary sentence is never mistaken for a rating.
 */
const RATING_LINE = /^\d{1,2}([.,]\d{1,2})?\s*(\/\s*\d{1,3})?$/;

export type CaptionParseResult =
  | { readonly ok: true; readonly movie: Omit<CreateMovieInput, 'fileId'> }
  | { readonly ok: false; readonly problem: string };

export function parseMovieCaption(caption: string): CaptionParseResult {
  const lines = caption
    .split('\n')
    .map((line) => line.trim())
    // Blank lines are dropped, not preserved: admins leave trailing newlines,
    // and an empty line 2 must not shift the description into the rating slot.
    .filter((line) => line.length > 0);

  const [titleLine, ...rest] = lines;

  if (titleLine === undefined) {
    return { ok: false, problem: 'Caption bo‘sh.' };
  }

  const titleProblem = firstError(movieTitleSchema.safeParse(titleLine));
  if (titleProblem !== null) {
    return { ok: false, problem: titleProblem };
  }

  let rating: string | null = null;
  let descriptionLines = rest;

  const second = rest[0];
  if (second !== undefined && RATING_LINE.test(second)) {
    // Normalised so "8,6" and "8.6" are stored the same way.
    rating = second.replace(',', '.');
    descriptionLines = rest.slice(1);

    const ratingProblem = firstError(movieRatingSchema.safeParse(rating));
    if (ratingProblem !== null) {
      return { ok: false, problem: ratingProblem };
    }
  }

  const description = descriptionLines.join('\n');
  if (description.length > 0) {
    const descriptionProblem = firstError(movieDescriptionSchema.safeParse(description));
    if (descriptionProblem !== null) {
      return { ok: false, problem: descriptionProblem };
    }
  }

  return {
    ok: true,
    movie: {
      title: titleLine,
      rating,
      description: description.length > 0 ? description : null,
    },
  };
}
