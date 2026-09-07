import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PAGE_SIZE,
  MAX_CODE_ATTEMPTS,
  MovieService,
} from '../src/services/movie.service.js';
import type { CreateMovieInput } from '../src/types/movie.types.js';
import {
  CodeGenerationFailedError,
  DuplicateCodeError,
  MovieNotFoundError,
} from '../src/utils/errors.util.js';
import { InMemoryMovieRepository } from './helpers/in-memory-movie.repository.js';

function input(overrides: Partial<CreateMovieInput> = {}): CreateMovieInput {
  return {
    title: 'Interstellar',
    rating: '8.6',
    description: 'A team travels through a wormhole.',
    fileId: 'BAACAgIAAxkBAAI',
    ...overrides,
  };
}

describe('MovieService', () => {
  let repository: InMemoryMovieRepository;
  let service: MovieService;

  beforeEach(() => {
    repository = new InMemoryMovieRepository();
    service = new MovieService(repository);
  });

  /** Uploads `count` movies and returns the codes they were given. */
  async function uploadMany(count: number): Promise<string[]> {
    const codes: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const movie = await service.createMovie(input({ title: `Movie ${String(i)}` }));
      codes.push(movie.code);
    }
    return codes;
  }

  describe('code assignment', () => {
    it('gives the first movie a single-digit code', async () => {
      const movie = await service.createMovie(input());

      expect(movie.code).toMatch(/^[1-9]$/);
    });

    it('fills the whole single-digit tier before growing', async () => {
      const codes = await uploadMany(9);

      expect(new Set(codes)).toEqual(new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9']));
    });

    it('moves to two digits once the first tier is full', async () => {
      await uploadMany(9);

      const tenth = await service.createMovie(input());

      expect(tenth.code).toMatch(/^[1-9]\d$/);
    });

    it('moves to three digits once the second tier is full', async () => {
      await uploadMany(99);

      const next = await service.createMovie(input());

      expect(next.code).toMatch(/^[1-9]\d{2}$/);
    });

    it('never repeats a code', async () => {
      const codes = await uploadMany(120);

      expect(new Set(codes).size).toBe(120);
    });

    it('never issues a code starting with zero', async () => {
      const codes = await uploadMany(120);

      expect(codes.every((code) => !code.startsWith('0'))).toBe(true);
    });

    it('does not hand out codes in order', async () => {
      // Nine uploads take the whole first tier, so order is only visible from
      // the second tier onwards.
      await uploadMany(9);
      const codes = await uploadMany(20);

      const consecutive = codes.slice(1).filter((code, i) => Number(code) === Number(codes[i]) + 1);

      expect(consecutive.length).toBeLessThan(codes.length / 2);
    });

    it('reuses a freed short code before growing again', async () => {
      const codes = await uploadMany(9);
      const freed = codes[3];
      expect(freed).toBeDefined();
      await service.deleteMovie(freed ?? '');

      const next = await service.createMovie(input());

      expect(next.code).toBe(freed);
    });

    it('leaves legacy six-digit codes out of the way', async () => {
      // A movie stored before short codes existed occupies no short slot.
      await repository.create({
        code: '000007',
        title: 'Legacy',
        rating: null,
        description: null,
        fileId: 'f',
      });

      const movie = await service.createMovie(input());

      expect(movie.code).toMatch(/^[1-9]$/);
    });

    it('never lets the caller choose the code', async () => {
      const smuggled = { ...input(), code: '999999' } as CreateMovieInput;

      const movie = await service.createMovie(smuggled);

      expect(movie.code).not.toBe('999999');
      expect(movie.code).toMatch(/^[1-9]$/);
    });

    it('retries when the insert loses a race', async () => {
      const create = vi.spyOn(repository, 'create');
      create.mockRejectedValueOnce(new DuplicateCodeError('1'));

      const movie = await service.createMovie(input());

      expect(movie.code).toMatch(/^[1-9]$/);
      expect(create).toHaveBeenCalledTimes(2);
    });

    it('gives up after MAX_CODE_ATTEMPTS lost races', async () => {
      vi.spyOn(repository, 'create').mockRejectedValue(new DuplicateCodeError('1'));

      await expect(service.createMovie(input())).rejects.toThrow(CodeGenerationFailedError);
    });

    it('reports how many attempts were made', async () => {
      vi.spyOn(repository, 'create').mockRejectedValue(new DuplicateCodeError('1'));

      await expect(service.createMovie(input())).rejects.toMatchObject({
        attempts: MAX_CODE_ATTEMPTS,
      });
    });

    it('never surfaces DuplicateCodeError to the caller', async () => {
      vi.spyOn(repository, 'create').mockRejectedValue(new DuplicateCodeError('1'));

      const failure: unknown = await service.createMovie(input()).catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(DuplicateCodeError);
      expect(failure).toBeInstanceOf(CodeGenerationFailedError);
    });

    it('propagates repository failures that are not collisions', async () => {
      const boom = new Error('connection lost');
      vi.spyOn(repository, 'create').mockRejectedValue(boom);

      await expect(service.createMovie(input())).rejects.toThrow(boom);
    });
  });

  describe('createMovie', () => {
    it('stores the supplied fields', async () => {
      const movie = await service.createMovie(input());

      expect(movie.title).toBe('Interstellar');
      expect(movie.rating).toBe('8.6');
      expect(await repository.findByCode(movie.code)).not.toBeNull();
    });
  });

  describe('getMovieByCode', () => {
    it('returns the stored movie', async () => {
      const created = await service.createMovie(input());

      expect((await service.getMovieByCode(created.code)).title).toBe('Interstellar');
    });

    it('throws MovieNotFoundError instead of returning null', async () => {
      await expect(service.getMovieByCode('999999')).rejects.toThrow(MovieNotFoundError);
    });

    it('carries the code on the error for logging', async () => {
      await expect(service.getMovieByCode('424242')).rejects.toMatchObject({ code: '424242' });
    });
  });

  describe('listMovies', () => {
    beforeEach(async () => {
      await uploadMany(5);
    });

    it('defaults to page 1 with the default page size', async () => {
      const page = await service.listMovies();

      expect(page.page).toBe(1);
      expect(page.pageSize).toBe(DEFAULT_PAGE_SIZE);
      expect(page.total).toBe(5);
      expect(page.movies).toHaveLength(5);
    });

    it('returns newest first', async () => {
      const page = await service.listMovies();

      expect(page.movies[0]?.title).toBe('Movie 4');
    });

    it('splits results across pages', async () => {
      const first = await service.listMovies({ page: 1, pageSize: 2 });
      const second = await service.listMovies({ page: 2, pageSize: 2 });

      expect(first.movies.map((movie) => movie.title)).toEqual(['Movie 4', 'Movie 3']);
      expect(second.movies.map((movie) => movie.title)).toEqual(['Movie 2', 'Movie 1']);
      expect(first.totalPages).toBe(3);
    });

    it('returns an empty page past the end rather than failing', async () => {
      const page = await service.listMovies({ page: 99, pageSize: 2 });

      expect(page.movies).toEqual([]);
      expect(page.total).toBe(5);
    });

    it('clamps a zero or negative page to the first one', async () => {
      expect((await service.listMovies({ page: 0, pageSize: 2 })).page).toBe(1);
      expect((await service.listMovies({ page: -5, pageSize: 2 })).page).toBe(1);
    });

    it('clamps an unusable page size instead of dividing by zero', async () => {
      const page = await service.listMovies({ page: 1, pageSize: 0 });

      expect(page.pageSize).toBe(1);
      expect(Number.isFinite(page.totalPages)).toBe(true);
      expect(page.totalPages).toBe(5);
    });

    it('reports one page when there is nothing stored', async () => {
      const empty = new MovieService(new InMemoryMovieRepository());

      const page = await empty.listMovies();

      expect(page.total).toBe(0);
      expect(page.totalPages).toBe(1);
      expect(page.movies).toEqual([]);
    });
  });

  describe('updateMovie', () => {
    let code: string;

    beforeEach(async () => {
      code = (await service.createMovie(input())).code;
    });

    it('changes only the supplied fields', async () => {
      const updated = await service.updateMovie(code, { title: 'Renamed' });

      expect(updated.title).toBe('Renamed');
      expect(updated.rating).toBe('8.6');
    });

    it('clears a field on an explicit null', async () => {
      expect((await service.updateMovie(code, { rating: null })).rating).toBeNull();
    });

    it('leaves the code untouched', async () => {
      expect((await service.updateMovie(code, { title: 'Renamed' })).code).toBe(code);
    });

    it('throws MovieNotFoundError for an unknown code', async () => {
      await expect(service.updateMovie('999999', { title: 'x' })).rejects.toThrow(
        MovieNotFoundError,
      );
    });
  });

  describe('deleteMovie', () => {
    let code: string;

    beforeEach(async () => {
      code = (await service.createMovie(input())).code;
    });

    it('removes the movie', async () => {
      await service.deleteMovie(code);

      await expect(service.getMovieByCode(code)).rejects.toThrow(MovieNotFoundError);
    });

    it('reports a second delete rather than succeeding silently', async () => {
      await service.deleteMovie(code);

      await expect(service.deleteMovie(code)).rejects.toThrow(MovieNotFoundError);
    });
  });
});
