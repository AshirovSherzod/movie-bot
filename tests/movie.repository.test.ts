import { beforeEach, describe, expect, it } from 'vitest';
import type { MovieRepository } from '../src/repositories/movie.repository.js';
import type { NewMovie } from '../src/types/movie.types.js';
import { DuplicateCodeError } from '../src/utils/errors.util.js';
import { InMemoryMovieRepository } from './helpers/in-memory-movie.repository.js';

function newMovie(overrides: Partial<NewMovie> = {}): NewMovie {
  return {
    code: '123456',
    title: 'Interstellar',
    rating: '8.6',
    description: 'A team travels through a wormhole.',
    fileId: 'BAACAgIAAxkBAAI',
    ...overrides,
  };
}

/**
 * The contract every MovieRepository must satisfy (CLAUDE.md §4, Liskov).
 * PrismaMovieRepository will be run against this same suite once a database
 * is available.
 */
describe('MovieRepository contract (in-memory)', () => {
  let repository: MovieRepository;

  beforeEach(() => {
    repository = new InMemoryMovieRepository();
  });

  describe('create', () => {
    it('stores the movie and assigns id and timestamps', async () => {
      const created = await repository.create(newMovie());

      expect(created.id).not.toBe('');
      expect(created.code).toBe('123456');
      expect(created.title).toBe('Interstellar');
      expect(created.createdAt).toBeInstanceOf(Date);
      expect(created.updatedAt).toBeInstanceOf(Date);
    });

    it('preserves null for the optional fields', async () => {
      const created = await repository.create(newMovie({ rating: null, description: null }));

      expect(created.rating).toBeNull();
      expect(created.description).toBeNull();
    });

    it('throws DuplicateCodeError when the code is taken', async () => {
      await repository.create(newMovie({ code: '111111' }));

      await expect(repository.create(newMovie({ code: '111111' }))).rejects.toThrow(
        DuplicateCodeError,
      );
    });

    it('does not overwrite the existing movie on a duplicate code', async () => {
      await repository.create(newMovie({ code: '111111', title: 'First' }));
      await expect(
        repository.create(newMovie({ code: '111111', title: 'Second' })),
      ).rejects.toThrow(DuplicateCodeError);

      const stored = await repository.findByCode('111111');
      expect(stored?.title).toBe('First');
    });
  });

  describe('findByCode / existsByCode', () => {
    it('returns null for an unknown code rather than throwing', async () => {
      expect(await repository.findByCode('000000')).toBeNull();
    });

    it('reports existence without returning the row', async () => {
      await repository.create(newMovie({ code: '222222' }));

      expect(await repository.existsByCode('222222')).toBe(true);
      expect(await repository.existsByCode('333333')).toBe(false);
    });
  });

  describe('list / count', () => {
    beforeEach(async () => {
      for (const code of ['100001', '100002', '100003']) {
        await repository.create(newMovie({ code, title: `Movie ${code}` }));
      }
    });

    it('returns newest first', async () => {
      const movies = await repository.list({ limit: 10, offset: 0 });
      expect(movies.map((movie) => movie.code)).toEqual(['100003', '100002', '100001']);
    });

    it('honours limit and offset', async () => {
      const page = await repository.list({ limit: 2, offset: 1 });
      expect(page.map((movie) => movie.code)).toEqual(['100002', '100001']);
    });

    it('returns an empty array past the end instead of throwing', async () => {
      expect(await repository.list({ limit: 10, offset: 99 })).toEqual([]);
    });

    it('counts every stored movie', async () => {
      expect(await repository.count()).toBe(3);
    });
  });

  describe('updateByCode', () => {
    beforeEach(async () => {
      await repository.create(newMovie({ code: '444444' }));
    });

    it('applies only the supplied fields', async () => {
      const updated = await repository.updateByCode('444444', { title: 'Renamed' });

      expect(updated?.title).toBe('Renamed');
      expect(updated?.rating).toBe('8.6');
      expect(updated?.description).toBe('A team travels through a wormhole.');
    });

    it('treats an explicit null as "clear this field"', async () => {
      const updated = await repository.updateByCode('444444', { rating: null });
      expect(updated?.rating).toBeNull();
    });

    it('leaves everything unchanged for an empty patch', async () => {
      const before = await repository.findByCode('444444');
      const updated = await repository.updateByCode('444444', {});

      expect(updated?.title).toBe(before?.title);
      expect(updated?.rating).toBe(before?.rating);
    });

    it('never changes the code', async () => {
      const updated = await repository.updateByCode('444444', { title: 'Renamed' });
      expect(updated?.code).toBe('444444');
    });

    it('moves updatedAt forward but leaves createdAt alone', async () => {
      const before = await repository.findByCode('444444');
      const updated = await repository.updateByCode('444444', { title: 'Renamed' });

      expect(updated?.createdAt).toEqual(before?.createdAt);
      expect(updated?.updatedAt.getTime()).toBeGreaterThan(before?.updatedAt.getTime() ?? 0);
    });

    it('returns null for an unknown code rather than throwing', async () => {
      expect(await repository.updateByCode('000000', { title: 'x' })).toBeNull();
    });
  });

  describe('deleteByCode', () => {
    it('returns true and removes the movie', async () => {
      await repository.create(newMovie({ code: '555555' }));

      expect(await repository.deleteByCode('555555')).toBe(true);
      expect(await repository.findByCode('555555')).toBeNull();
      expect(await repository.count()).toBe(0);
    });

    it('returns false for an unknown code rather than throwing', async () => {
      expect(await repository.deleteByCode('000000')).toBe(false);
    });

    it('frees the code for reuse', async () => {
      await repository.create(newMovie({ code: '666666', title: 'First' }));
      await repository.deleteByCode('666666');

      const recreated = await repository.create(newMovie({ code: '666666', title: 'Second' }));
      expect(recreated.title).toBe('Second');
    });
  });
});
