import { Prisma, type Movie as PrismaMovie } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PrismaMovieRepository,
  type MoviePrismaClient,
} from '../src/repositories/prisma-movie.repository.js';
import { DuplicateCodeError } from '../src/utils/errors.util.js';

const row: PrismaMovie = {
  id: 'cuid-1',
  code: '123456',
  title: 'Interstellar',
  rating: '8.6',
  description: 'A team travels through a wormhole.',
  fileId: 'BAACAgIAAxkBAAI',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
};

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('boom', { code, clientVersion: '7.10.0' });
}

/** Only the delegate methods the repository touches. */
function fakeClient() {
  return {
    movie: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
}

describe('PrismaMovieRepository', () => {
  let client: ReturnType<typeof fakeClient>;
  let repository: PrismaMovieRepository;

  beforeEach(() => {
    client = fakeClient();
    repository = new PrismaMovieRepository(client as unknown as MoviePrismaClient);
  });

  describe('row mapping', () => {
    it('maps every column onto the domain object', async () => {
      client.movie.findUnique.mockResolvedValue(row);

      const movie = await repository.findByCode('123456');

      expect(movie).toEqual({
        id: 'cuid-1',
        code: '123456',
        title: 'Interstellar',
        rating: '8.6',
        description: 'A team travels through a wormhole.',
        fileId: 'BAACAgIAAxkBAAI',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      });
    });

    it('returns null when Prisma finds nothing', async () => {
      client.movie.findUnique.mockResolvedValue(null);
      expect(await repository.findByCode('000000')).toBeNull();
    });
  });

  describe('create', () => {
    it('translates a unique violation into DuplicateCodeError', async () => {
      client.movie.create.mockRejectedValue(prismaError('P2002'));

      await expect(
        repository.create({
          code: '123456',
          title: 't',
          rating: null,
          description: null,
          fileId: 'f',
        }),
      ).rejects.toThrow(DuplicateCodeError);
    });

    it('lets unrelated Prisma errors through untouched', async () => {
      client.movie.create.mockRejectedValue(prismaError('P1001'));

      await expect(
        repository.create({
          code: '123456',
          title: 't',
          rating: null,
          description: null,
          fileId: 'f',
        }),
      ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
    });
  });

  describe('existsByCode', () => {
    it('selects only the id, not the whole row', async () => {
      client.movie.findUnique.mockResolvedValue({ id: 'cuid-1' });

      expect(await repository.existsByCode('123456')).toBe(true);
      expect(client.movie.findUnique).toHaveBeenCalledWith({
        where: { code: '123456' },
        select: { id: true },
      });
    });

    it('is false when nothing matches', async () => {
      client.movie.findUnique.mockResolvedValue(null);
      expect(await repository.existsByCode('000000')).toBe(false);
    });
  });

  describe('list', () => {
    it('orders newest first and passes limit and offset through', async () => {
      client.movie.findMany.mockResolvedValue([row]);

      const movies = await repository.list({ limit: 5, offset: 10 });

      expect(movies).toHaveLength(1);
      expect(client.movie.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
        take: 5,
        skip: 10,
      });
    });
  });

  describe('updateByCode', () => {
    it('returns null when Prisma reports the record is missing', async () => {
      client.movie.update.mockRejectedValue(prismaError('P2025'));
      expect(await repository.updateByCode('000000', { title: 'x' })).toBeNull();
    });

    it('rethrows anything that is not a missing record', async () => {
      client.movie.update.mockRejectedValue(prismaError('P2002'));
      await expect(repository.updateByCode('123456', { title: 'x' })).rejects.toThrow(
        Prisma.PrismaClientKnownRequestError,
      );
    });
  });

  describe('deleteByCode', () => {
    it('returns true after a successful delete', async () => {
      client.movie.delete.mockResolvedValue(row);
      expect(await repository.deleteByCode('123456')).toBe(true);
    });

    it('returns false when the record is missing', async () => {
      client.movie.delete.mockRejectedValue(prismaError('P2025'));
      expect(await repository.deleteByCode('000000')).toBe(false);
    });
  });
});
