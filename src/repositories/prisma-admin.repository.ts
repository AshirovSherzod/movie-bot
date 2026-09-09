import { Prisma, type Admin as PrismaAdmin, type PrismaClient } from '@prisma/client';
import type { AdminRepository } from './admin.repository.js';
import type { Admin, NewAdmin } from '../types/admin.types.js';
import { AdminAlreadyExistsError } from '../utils/errors.util.js';

/** Prisma's unique-constraint violation. */
const UNIQUE_VIOLATION = 'P2002';

/** The slice of PrismaClient this repository uses (§4, Interface Segregation). */
export type AdminPrismaClient = Pick<PrismaClient, 'admin'>;

/**
 * Prisma row -> domain object.
 *
 * Telegram ids are stored as bigint because they outgrew 32 bits, but they stay
 * below 2^53, so narrowing to a number here is exact and keeps bigint out of
 * every caller.
 */
function toDomain(row: PrismaAdmin): Admin {
  return {
    telegramId: Number(row.telegramId),
    name: row.name,
    addedBy: Number(row.addedBy),
    addedAt: row.addedAt,
  };
}

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/**
 * Prisma-backed admin storage (CLAUDE.md §3): queries only, no business rules.
 *
 * Whether someone *may* be appointed is decided by AdminService; this only
 * records the decision, and translates Prisma's error codes so nothing upstream
 * has to recognise them.
 */
export class PrismaAdminRepository implements AdminRepository {
  constructor(private readonly prisma: AdminPrismaClient) {}

  async add(admin: NewAdmin): Promise<Admin> {
    try {
      const row = await this.prisma.admin.create({
        data: {
          telegramId: BigInt(admin.telegramId),
          name: admin.name,
          addedBy: BigInt(admin.addedBy),
        },
      });
      return toDomain(row);
    } catch (error) {
      if (isPrismaError(error, UNIQUE_VIOLATION)) {
        throw new AdminAlreadyExistsError(admin.telegramId);
      }
      throw error;
    }
  }

  async remove(telegramId: number): Promise<boolean> {
    // deleteMany rather than delete: a missing row is a normal outcome here, and
    // this reports it as a count instead of raising P2025 to be caught again.
    const result = await this.prisma.admin.deleteMany({
      where: { telegramId: BigInt(telegramId) },
    });
    return result.count > 0;
  }

  async findByTelegramId(telegramId: number): Promise<Admin | null> {
    const row = await this.prisma.admin.findUnique({
      where: { telegramId: BigInt(telegramId) },
    });
    return row === null ? null : toDomain(row);
  }

  async exists(telegramId: number): Promise<boolean> {
    const row = await this.prisma.admin.findUnique({
      where: { telegramId: BigInt(telegramId) },
      select: { id: true },
    });
    return row !== null;
  }

  async list(): Promise<Admin[]> {
    const rows = await this.prisma.admin.findMany({ orderBy: { addedAt: 'asc' } });
    return rows.map(toDomain);
  }
}
