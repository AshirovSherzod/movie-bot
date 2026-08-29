import { randomInt } from 'node:crypto';

/**
 * Everything about the shape of a movie code lives here, so the generator and
 * every validator agree on one definition.
 *
 * CLAUDE.md §7: codes are generated with `crypto.randomInt`, never `Math.random`.
 * Six digits is a small search space on purpose — brute-force is stopped by the
 * per-user rate limit, not by code length.
 */
export const MOVIE_CODE_LENGTH = 6;

/** Exclusive upper bound: 10^6, so every value fits in exactly six digits. */
const MOVIE_CODE_UPPER_BOUND = 10 ** MOVIE_CODE_LENGTH;

/** Anchored so it rejects padded or embedded input like " 123456" or "1234567". */
export const MOVIE_CODE_PATTERN = /^\d{6}$/;

/**
 * Returns a cryptographically random code, zero-padded to a fixed width —
 * `7` becomes `"000007"`, never `"7"`.
 *
 * Uniqueness is not guaranteed here: collisions are the caller's problem,
 * because only the repository knows which codes are already taken.
 */
export function generateMovieCode(): string {
  const value = randomInt(0, MOVIE_CODE_UPPER_BOUND);
  return value.toString().padStart(MOVIE_CODE_LENGTH, '0');
}

/** Narrowing guard for code-shaped strings. Handlers still validate with zod (§7). */
export function isMovieCode(value: string): boolean {
  return MOVIE_CODE_PATTERN.test(value);
}
