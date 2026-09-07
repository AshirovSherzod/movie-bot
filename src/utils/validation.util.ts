import { z } from 'zod';
import { MOVIE_CODE_PATTERN } from './code-generator.util.js';

/**
 * Schemas for input that arrives from Telegram (CLAUDE.md §7, §8).
 *
 * Everything here runs at the handler boundary, before a service is called, so
 * services can trust what they receive. Values are trimmed first: users paste
 * codes with stray spaces, and a leading space should not read as "not a code".
 */

/** Telegram captions cap at 1024 characters; the rest of the caption needs room. */
const MAX_DESCRIPTION_LENGTH = 700;
const MAX_TITLE_LENGTH = 200;
const MAX_RATING_LENGTH = 20;

export const movieCodeSchema = z
  .string()
  .trim()
  .regex(MOVIE_CODE_PATTERN, 'Kod faqat raqamlardan iborat bo‘lishi kerak.');

export const movieTitleSchema = z
  .string()
  .trim()
  .min(1, 'Sarlavha bo‘sh bo‘lishi mumkin emas.')
  .max(MAX_TITLE_LENGTH, `Sarlavha ${String(MAX_TITLE_LENGTH)} belgidan oshmasin.`);

export const movieRatingSchema = z
  .string()
  .trim()
  .min(1, 'Reyting bo‘sh bo‘lishi mumkin emas.')
  .max(MAX_RATING_LENGTH, `Reyting ${String(MAX_RATING_LENGTH)} belgidan oshmasin.`);

export const movieDescriptionSchema = z
  .string()
  .trim()
  .min(1, 'Tavsif bo‘sh bo‘lishi mumkin emas.')
  .max(MAX_DESCRIPTION_LENGTH, `Tavsif ${String(MAX_DESCRIPTION_LENGTH)} belgidan oshmasin.`);

/**
 * Returns the first validation message, or `null` when the value is fine.
 *
 * Conversations re-ask rather than abort, so they need the message without an
 * exception being thrown and unwinding the flow.
 */
export function firstError(result: z.ZodSafeParseResult<unknown>): string | null {
  if (result.success) {
    return null;
  }
  return result.error.issues[0]?.message ?? 'Noto‘g‘ri qiymat.';
}
