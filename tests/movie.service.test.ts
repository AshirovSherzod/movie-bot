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

const generatorMocks = vi.hoisted(() => ({ generateMovieCode: vi.fn() }));

vi.mock('../src/utils/code-generator.util.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/utils/code-generator.util.js')>();
  return { ...actual, generateMovieCode: generatorMocks.generateMovieCode };
});

function input(overrides: Partial<CreateMovieInput> = {}): CreateMovieInput {
  return {
    title: 'Interstellar',
    rating: '8.6',
    description: 'A team travels through a wormhole.',
    fileId: 'BAACAgIAAxkBAAI',
    ...overrides,
  };
}

/** Hands out the given codes in order, then keeps repeating a fallback. */
function codeSequence(...codes: string[]): void {
  const queue = [...codes];
  generatorMocks.generateMovieCode.mockImplementation(() => queue.shift() ?? '999999');
}

describe('MovieService', () => {
  let repository: InMemoryMovieRepository;
  let service: MovieService;

  beforeEach(() => {
    generatorMocks.generateMovieCode.mockReset();
    codeSequence('100001');
    repository = new InMemoryMovieRepository();
    service = new MovieService(repository);
  });

  describe('createMovie', () => {
    it('stores the movie under a generated code', async () => {
      const movie = await service.createMovie(input());

      expect(movie.code).toBe('100001');
      expect(movie.title).toBe('Interstellar');
      expect(await repository.findByCode('100001')).not.toBeNull();
    });

    it('never lets the caller choose the code', async () => {
      // Passing `code` is a type error; this covers the runtime path too, for
      // values that arrive from unvalidated input.
      const smuggled = { ...input(), code: '000000' } as CreateMovieInput;

      const movie = await service.createMovie(smuggled);

      expect(movie.code).toBe('100001');
    });

    it('retries with a new code when the first one collides', async () => {
      codeSequence('100001', '100001', '100002');
      await service.createMovie(input({ title: 'First' }));

      const second = await service.createMovie(input({ title: 'Second' }));

      expect(second.code).toBe('100002');
      expect(generatorMocks.generateMovieCode).toHaveBeenCalledTimes(3);
    });

    it('gives up after MAX_CODE_ATTEMPTS collisions', async () => {
      await service.createMovie(input());

      generatorMocks.generateMovieCode.mockReturnValue('100001');
      await expect(service.createMovie(input())).rejects.toThrow(CodeGenerationFailedError);
    });

    it('does not exceed MAX_CODE_ATTEMPTS draws', async () => {
      await service.createMovie(input());

      generatorMocks.generateMovieCode.mockReset();
      generatorMocks.generateMovieCode.mockReturnValue('100001');
      await expect(service.createMovie(input())).rejects.toThrow(CodeGenerationFailedError);

      expect(generatorMocks.generateMovieCode).toHaveBeenCalledTimes(MAX_CODE_ATTEMPTS);
    });

    it('reports how many attempts were made', async () => {
      await service.createMovie(input());
      generatorMocks.generateMovieCode.mockReturnValue('100001');

      await expect(service.createMovie(input())).rejects.toMatchObject({
        attempts: MAX_CODE_ATTEMPTS,
      });
    });

    it('propagates repository failures that are not collisions', async () => {
      const boom = new Error('connection lost');
      vi.spyOn(repository, 'create').mockRejectedValue(boom);

      await expect(service.createMovie(input())).rejects.toThrow(boom);
    });

    it('stops retrying as soon as a code succeeds', async () => {
      codeSequence('100001', '100002');
      await service.createMovie(input());
      await service.createMovie(input());

      expect(generatorMocks.generateMovieCode).toHaveBeenCalledTimes(2);
    });
  });

  describe('getMovieByCode', () => {
    it('returns the stored movie', async () => {
      await service.createMovie(input());

      expect((await service.getMovieByCode('100001')).title).toBe('Interstellar');
    });

    it('throws MovieNotFoundError instead of returning null', async () => {
      await expect(service.getMovieByCode('000000')).rejects.toThrow(MovieNotFoundError);
    });

    it('carries the code on the error for logging', async () => {
      await expect(service.getMovieByCode('424242')).rejects.toMatchObject({ code: '424242' });
    });
  });

  describe('listMovies', () => {
    beforeEach(async () => {
      codeSequence('100001', '100002', '100003', '100004', '100005');
      for (let i = 0; i < 5; i += 1) {
        await service.createMovie(input({ title: `Movie ${String(i)}` }));
      }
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

      expect(page.movies[0]?.code).toBe('100005');
    });

    it('splits results across pages', async () => {
      const first = await service.listMovies({ page: 1, pageSize: 2 });
      const second = await service.listMovies({ page: 2, pageSize: 2 });

      expect(first.movies.map((movie) => movie.code)).toEqual(['100005', '100004']);
      expect(second.movies.map((movie) => movie.code)).toEqual(['100003', '100002']);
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
    beforeEach(async () => {
      await service.createMovie(input());
    });

    it('changes only the supplied fields', async () => {
      const updated = await service.updateMovie('100001', { title: 'Renamed' });

      expect(updated.title).toBe('Renamed');
      expect(updated.rating).toBe('8.6');
    });

    it('clears a field on an explicit null', async () => {
      expect((await service.updateMovie('100001', { rating: null })).rating).toBeNull();
    });

    it('leaves the code untouched', async () => {
      expect((await service.updateMovie('100001', { title: 'Renamed' })).code).toBe('100001');
    });

    it('throws MovieNotFoundError for an unknown code', async () => {
      await expect(service.updateMovie('000000', { title: 'x' })).rejects.toThrow(
        MovieNotFoundError,
      );
    });
  });

  describe('deleteMovie', () => {
    beforeEach(async () => {
      await service.createMovie(input());
    });

    it('removes the movie', async () => {
      await service.deleteMovie('100001');

      await expect(service.getMovieByCode('100001')).rejects.toThrow(MovieNotFoundError);
    });

    it('reports a second delete rather than succeeding silently', async () => {
      await service.deleteMovie('100001');

      await expect(service.deleteMovie('100001')).rejects.toThrow(MovieNotFoundError);
    });

    it('frees the code for a later upload', async () => {
      await service.deleteMovie('100001');
      codeSequence('100001');

      expect((await service.createMovie(input({ title: 'Second' }))).code).toBe('100001');
    });
  });

  describe('collision handling is internal', () => {
    it('never surfaces DuplicateCodeError to the caller', async () => {
      generatorMocks.generateMovieCode.mockReturnValue('100001');
      await service.createMovie(input());

      const failure: unknown = await service.createMovie(input()).catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(DuplicateCodeError);
      expect(failure).toBeInstanceOf(CodeGenerationFailedError);
    });
  });
});
