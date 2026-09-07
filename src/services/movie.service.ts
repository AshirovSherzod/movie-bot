import type { MovieRepository } from '../repositories/movie.repository.js';
import type {
  CreateMovieInput,
  Movie,
  MoviePage,
  MoviePageRequest,
  MovieUpdate,
} from '../types/movie.types.js';
import {
  MAX_CODE_LENGTH,
  MIN_CODE_LENGTH,
  pickRandom,
  randomCodeInTier,
  tierFor,
} from '../utils/code-generator.util.js';
import {
  CodeGenerationFailedError,
  DuplicateCodeError,
  MovieNotFoundError,
} from '../utils/errors.util.js';

/**
 * How many codes to try before giving up.
 *
 * With six digits there are a million codes, so at a thousand stored movies a
 * single draw collides roughly once in a thousand times; ten in a row is not
 * something that happens by chance. Hitting this limit means the table is
 * saturated, not that the caller was unlucky.
 */
export const MAX_CODE_ATTEMPTS = 10;

/**
 * Above this many slots a tier is enumerated by random draw instead of by
 * listing every free code. The small tiers are worth enumerating because they
 * fill up, and a random draw into a nearly full tier keeps missing; the large
 * ones are so sparse that a draw succeeds on the first try.
 */
const ENUMERATION_LIMIT = 10_000;

/** Used when a caller does not specify a page size. */
export const DEFAULT_PAGE_SIZE = 10;

/**
 * Business rules for movies (CLAUDE.md §3).
 *
 * Takes plain arguments and returns plain data — no grammY types, so it can be
 * tested without simulating Telegram. Depends on the MovieRepository interface
 * rather than on Prisma (§4, Dependency Inversion), which is what lets these
 * rules be exercised against an in-memory implementation.
 *
 * Input is expected to be validated at the handler boundary already (§8), so
 * nothing here re-checks shapes.
 */
export class MovieService {
  constructor(private readonly movies: MovieRepository) {}

  /**
   * Stores a movie under the shortest code still available.
   *
   * The chosen code is still written optimistically and retried on rejection:
   * reading which codes are taken and then inserting leaves a window in which a
   * concurrent upload can claim the same one, and the unique constraint is the
   * only thing that closes it.
   *
   * @throws CodeGenerationFailedError after {@link MAX_CODE_ATTEMPTS} collisions.
   */
  async createMovie(input: CreateMovieInput): Promise<Movie> {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = await this.nextFreeCode();

      try {
        // Fields are listed explicitly rather than spread: a spread would let an
        // unexpected `code` on the input override the generated one, which is
        // exactly the randomness this method exists to guarantee (§7).
        return await this.movies.create({
          code,
          title: input.title,
          rating: input.rating,
          description: input.description,
          fileId: input.fileId,
        });
      } catch (error) {
        if (error instanceof DuplicateCodeError) {
          continue;
        }
        throw error;
      }
    }

    throw new CodeGenerationFailedError(MAX_CODE_ATTEMPTS);
  }

  /**
   * Picks a code from the shortest tier that still has a free slot.
   *
   * Within a tier the choice is random, never the next number up: sequential
   * codes would let anyone who received one guess the neighbours, and would
   * leak how many movies exist.
   *
   * Legacy six-digit codes with a leading zero sit outside every tier's numeric
   * range, so they occupy no slot and simply never collide.
   *
   * @throws CodeGenerationFailedError when every tier up to the maximum length
   * is full — which needs a billion movies, not bad luck.
   */
  private async nextFreeCode(): Promise<string> {
    const used = new Set(await this.movies.listAllCodes());

    for (let length = MIN_CODE_LENGTH; length <= MAX_CODE_LENGTH; length += 1) {
      const tier = tierFor(length);

      if (tier.size <= ENUMERATION_LIMIT) {
        const free: string[] = [];
        for (let value = tier.min; value <= tier.max; value += 1) {
          const candidate = String(value);
          if (!used.has(candidate)) {
            free.push(candidate);
          }
        }

        const chosen = pickRandom(free);
        if (chosen !== undefined) {
          return chosen;
        }
        continue;
      }

      // Large tiers are sparse enough that a random draw lands on a free code
      // almost immediately; listing millions of candidates to pick one would not.
      for (let draw = 0; draw < MAX_CODE_ATTEMPTS; draw += 1) {
        const candidate = randomCodeInTier(tier);
        if (!used.has(candidate)) {
          return candidate;
        }
      }
    }

    throw new CodeGenerationFailedError(MAX_CODE_ATTEMPTS);
  }

  /**
   * Looks up the movie a user asked for.
   *
   * @throws MovieNotFoundError so the handler does not have to decide what an
   * empty result means.
   */
  async getMovieByCode(code: string): Promise<Movie> {
    const movie = await this.movies.findByCode(code);
    if (movie === null) {
      throw new MovieNotFoundError(code);
    }
    return movie;
  }

  /**
   * One page of movies, newest first.
   *
   * Pages are one-based and clamped: a page beyond the end returns an empty
   * list rather than failing, which keeps "next page" buttons harmless.
   */
  async listMovies(request: Partial<MoviePageRequest> = {}): Promise<MoviePage> {
    const pageSize = Math.max(1, Math.trunc(request.pageSize ?? DEFAULT_PAGE_SIZE));
    const page = Math.max(1, Math.trunc(request.page ?? 1));

    const total = await this.movies.count();
    const movies = await this.movies.list({ limit: pageSize, offset: (page - 1) * pageSize });

    return {
      movies,
      total,
      page,
      pageSize,
      // At least one page, so an empty list still reads as "1 / 1" rather than "1 / 0".
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /**
   * Applies an admin edit. Absent fields are left alone; an explicit `null`
   * clears a field.
   *
   * @throws MovieNotFoundError if no movie carries this code.
   */
  async updateMovie(code: string, patch: MovieUpdate): Promise<Movie> {
    const updated = await this.movies.updateByCode(code, patch);
    if (updated === null) {
      throw new MovieNotFoundError(code);
    }
    return updated;
  }

  /**
   * Removes a movie, freeing its code for reuse.
   *
   * @throws MovieNotFoundError if the code matched nothing, so deleting twice
   * is reported rather than silently succeeding.
   */
  async deleteMovie(code: string): Promise<void> {
    const deleted = await this.movies.deleteByCode(code);
    if (!deleted) {
      throw new MovieNotFoundError(code);
    }
  }
}
