import type { MovieRepository } from '../repositories/movie.repository.js';
import type {
  CreateMovieInput,
  Movie,
  MoviePage,
  MoviePageRequest,
  MovieUpdate,
} from '../types/movie.types.js';
import { generateMovieCode } from '../utils/code-generator.util.js';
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
   * Stores a movie under a freshly generated code.
   *
   * Rather than asking whether a code is free and then inserting it, this
   * relies on the unique constraint and retries on rejection. Checking first
   * would leave a window in which another upload could take the same code
   * between the check and the insert.
   *
   * @throws CodeGenerationFailedError after {@link MAX_CODE_ATTEMPTS} collisions.
   */
  async createMovie(input: CreateMovieInput): Promise<Movie> {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      try {
        // Fields are listed explicitly rather than spread: a spread would let an
        // unexpected `code` on the input override the generated one, which is
        // exactly the randomness this method exists to guarantee (§7).
        return await this.movies.create({
          code: generateMovieCode(),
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
