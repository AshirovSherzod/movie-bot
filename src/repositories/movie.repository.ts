import type { Movie, MovieListOptions, MovieUpdate, NewMovie } from '../types/movie.types.js';

/**
 * Persistence contract for movies (CLAUDE.md §3, §4).
 *
 * Data access only — no business rules, no validation. Callers hand over data
 * they have already validated, and get plain domain objects back.
 *
 * Admin operations are keyed by `code` rather than `id`: the code is the handle
 * that appears in every bot command, so nothing has to look up an id first.
 *
 * Any implementation must be substitutable for any other (§4, Liskov), so the
 * "not found" conventions below are part of the contract, not an implementation
 * detail: reads return `null`, `deleteByCode` returns `false`, and `updateByCode`
 * returns `null`. Only `create` throws.
 */
export interface MovieRepository {
  /**
   * Stores a new movie.
   *
   * @throws DuplicateCodeError if the code is already taken.
   */
  create(movie: NewMovie): Promise<Movie>;

  /** Returns the movie with this code, or `null` if there is none. */
  findByCode(code: string): Promise<Movie | null>;

  /** Cheaper than `findByCode` when only existence matters — used for collision checks. */
  existsByCode(code: string): Promise<boolean>;

  /** Newest first, so the admin list shows recent uploads without extra sorting. */
  list(options: MovieListOptions): Promise<Movie[]>;

  /** Total number of stored movies, for pagination. */
  count(): Promise<number>;

  /**
   * Every code currently in use.
   *
   * Returned whole rather than queried per candidate because the service picks
   * the shortest tier that still has a free slot, which means knowing what is
   * taken across all of them. At this scale (CLAUDE.md §1, under 1000 movies)
   * that is one cheap query returning a few short strings.
   */
  listAllCodes(): Promise<string[]>;

  /**
   * Applies a partial update. Absent keys are left unchanged.
   *
   * @returns the updated movie, or `null` if no movie has this code.
   */
  updateByCode(code: string, patch: MovieUpdate): Promise<Movie | null>;

  /** @returns `true` if a movie was deleted, `false` if the code matched nothing. */
  deleteByCode(code: string): Promise<boolean>;
}
