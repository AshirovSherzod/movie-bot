import { Prisma, type Movie as PrismaMovie, type PrismaClient } from '@prisma/client';
import type { MovieRepository } from './movie.repository.js';
import type { Movie, MovieListOptions, MovieUpdate, NewMovie } from '../types/movie.types.js';
import { DuplicateCodeError } from '../utils/errors.util.js';

/** Prisma's unique-constraint violation. */
const UNIQUE_VIOLATION = 'P2002';
/** Prisma's "record required but not found", raised by update and delete. */
const RECORD_NOT_FOUND = 'P2025';

/**
 * The slice of PrismaClient this repository actually uses.
 *
 * Depending on the narrow shape rather than the whole client keeps the seam
 * small (§4, Interface Segregation) and lets tests pass a plain object.
 */
export type MoviePrismaClient = Pick<PrismaClient, 'movie'>;

/** Prisma row -> domain object. The only place that knows both shapes. */
function toDomain(row: PrismaMovie): Movie {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    rating: row.rating,
    description: row.description,
    fileId: row.fileId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/**
 * Prisma-backed persistence (CLAUDE.md §3): queries only, no business rules.
 *
 * Prisma error codes are translated into domain errors here so that nothing
 * upstream has to recognise Prisma's error shapes — that translation is part of
 * data access, not business logic.
 */
export class PrismaMovieRepository implements MovieRepository {
  constructor(private readonly prisma: MoviePrismaClient) {}

  async create(movie: NewMovie): Promise<Movie> {
    try {
      const row = await this.prisma.movie.create({ data: movie });
      return toDomain(row);
    } catch (error) {
      if (isPrismaError(error, UNIQUE_VIOLATION)) {
        throw new DuplicateCodeError(movie.code);
      }
      throw error;
    }
  }

  async findByCode(code: string): Promise<Movie | null> {
    const row = await this.prisma.movie.findUnique({ where: { code } });
    return row === null ? null : toDomain(row);
  }

  async existsByCode(code: string): Promise<boolean> {
    // `select: { id: true }` keeps the row payload minimal — this runs on every
    // code generation attempt.
    const row = await this.prisma.movie.findUnique({
      where: { code },
      select: { id: true },
    });
    return row !== null;
  }

  async list(options: MovieListOptions): Promise<Movie[]> {
    const rows = await this.prisma.movie.findMany({
      orderBy: { createdAt: 'desc' },
      take: options.limit,
      skip: options.offset,
    });
    return rows.map(toDomain);
  }

  async count(): Promise<number> {
    return await this.prisma.movie.count();
  }

  async listAllCodes(): Promise<string[]> {
    // Only the column that matters — the row payload is irrelevant here.
    const rows = await this.prisma.movie.findMany({ select: { code: true } });
    return rows.map((row) => row.code);
  }

  async updateByCode(code: string, patch: MovieUpdate): Promise<Movie | null> {
    try {
      const row = await this.prisma.movie.update({ where: { code }, data: patch });
      return toDomain(row);
    } catch (error) {
      if (isPrismaError(error, RECORD_NOT_FOUND)) {
        return null;
      }
      throw error;
    }
  }

  async deleteByCode(code: string): Promise<boolean> {
    try {
      await this.prisma.movie.delete({ where: { code } });
      return true;
    } catch (error) {
      if (isPrismaError(error, RECORD_NOT_FOUND)) {
        return false;
      }
      throw error;
    }
  }
}
