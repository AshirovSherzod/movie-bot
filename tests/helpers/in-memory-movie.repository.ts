import type { MovieRepository } from '../../src/repositories/movie.repository.js';
import type {
  Movie,
  MovieListOptions,
  MovieUpdate,
  NewMovie,
} from '../../src/types/movie.types.js';
import { DuplicateCodeError } from '../../src/utils/errors.util.js';

/**
 * In-memory MovieRepository for tests (CLAUDE.md §4, Liskov).
 *
 * Must behave identically to PrismaMovieRepository from a caller's point of
 * view — same return conventions, same thrown error — so services can be tested
 * against it without special-casing.
 */
export class InMemoryMovieRepository implements MovieRepository {
  private readonly movies = new Map<string, Movie>();
  private sequence = 0;

  /** Fixed clock, so ordering is deterministic instead of depending on timing. */
  private now(): Date {
    this.sequence += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence));
  }

  create(movie: NewMovie): Promise<Movie> {
    if (this.movies.has(movie.code)) {
      return Promise.reject(new DuplicateCodeError(movie.code));
    }

    const timestamp = this.now();
    const stored: Movie = {
      id: `movie-${String(this.movies.size + 1)}`,
      code: movie.code,
      title: movie.title,
      rating: movie.rating,
      description: movie.description,
      fileId: movie.fileId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    this.movies.set(stored.code, stored);
    return Promise.resolve(stored);
  }

  findByCode(code: string): Promise<Movie | null> {
    return Promise.resolve(this.movies.get(code) ?? null);
  }

  existsByCode(code: string): Promise<boolean> {
    return Promise.resolve(this.movies.has(code));
  }

  list(options: MovieListOptions): Promise<Movie[]> {
    const newestFirst = [...this.movies.values()].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
    return Promise.resolve(newestFirst.slice(options.offset, options.offset + options.limit));
  }

  count(): Promise<number> {
    return Promise.resolve(this.movies.size);
  }

  listAllCodes(): Promise<string[]> {
    return Promise.resolve([...this.movies.keys()]);
  }

  updateByCode(code: string, patch: MovieUpdate): Promise<Movie | null> {
    const existing = this.movies.get(code);
    if (existing === undefined) {
      return Promise.resolve(null);
    }

    // Spreading `patch` would copy explicitly-undefined keys over real values,
    // so absent keys are skipped one by one instead.
    const updated: Movie = {
      ...existing,
      ...(patch.title === undefined ? {} : { title: patch.title }),
      ...(patch.rating === undefined ? {} : { rating: patch.rating }),
      ...(patch.description === undefined ? {} : { description: patch.description }),
      ...(patch.fileId === undefined ? {} : { fileId: patch.fileId }),
      updatedAt: this.now(),
    };

    this.movies.set(code, updated);
    return Promise.resolve(updated);
  }

  deleteByCode(code: string): Promise<boolean> {
    return Promise.resolve(this.movies.delete(code));
  }
}
