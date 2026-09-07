import { randomInt } from 'node:crypto';

/**
 * Everything about the shape of a movie code lives here, so the generator and
 * every validator agree on one definition.
 *
 * Codes are handed out from the shortest tier that still has room: 1–9 first,
 * then 10–99, then 100–999, and so on. Short codes are far easier to type,
 * which is the whole point.
 *
 * The trade-off is deliberate and worth stating plainly: a one-digit code has
 * nine possibilities, so the code is no longer a secret — it is a convenient
 * identifier. CLAUDE.md §7 treated the code as part of the defence; with short
 * codes only the per-user rate limit remains, and it merely slows enumeration
 * rather than preventing it.
 *
 * Codes are still drawn with `crypto.randomInt`, never `Math.random`, and never
 * sequentially — consecutive uploads must not produce guessable neighbours.
 */
export const MIN_CODE_LENGTH = 1;

/** Nine digits stays well inside a safe integer and inside the column width. */
export const MAX_CODE_LENGTH = 9;

/**
 * Accepts 1–9 digits.
 *
 * Legacy codes generated before this change are six digits and may carry
 * leading zeros (`000007`), so the pattern cannot forbid them. New codes never
 * have a leading zero, which keeps `7` and `07` from looking like the same
 * movie.
 */
export const MOVIE_CODE_PATTERN = /^\d{1,9}$/;

/** One block of codes of the same length. */
export interface CodeTier {
  readonly length: number;
  readonly min: number;
  readonly max: number;
  readonly size: number;
}

/**
 * Bounds of the tier holding codes of `length` digits.
 *
 * The first tier starts at 1, not 0: a code of `0` reads as a mistake, and
 * dropping it costs one slot out of nine.
 */
export function tierFor(length: number): CodeTier {
  const min = length === 1 ? 1 : 10 ** (length - 1);
  const max = 10 ** length - 1;
  return { length, min, max, size: max - min + 1 };
}

/** A cryptographically random code from within one tier. */
export function randomCodeInTier(tier: CodeTier): string {
  return String(randomInt(tier.min, tier.max + 1));
}

/** Uniform choice from a list, using the same source as everything else here. */
export function pickRandom<T>(items: readonly T[]): T | undefined {
  if (items.length === 0) {
    return undefined;
  }
  return items[randomInt(0, items.length)];
}

/** Narrowing guard for code-shaped strings. Handlers still validate with zod (§7). */
export function isMovieCode(value: string): boolean {
  return MOVIE_CODE_PATTERN.test(value);
}
