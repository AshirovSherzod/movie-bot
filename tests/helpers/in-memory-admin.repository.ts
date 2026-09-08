import type { AdminRepository } from '../../src/repositories/admin.repository.js';
import type { Admin, NewAdmin } from '../../src/types/admin.types.js';
import { AdminAlreadyExistsError } from '../../src/utils/errors.util.js';

/**
 * In-memory AdminRepository for tests (CLAUDE.md §4, Liskov).
 *
 * Must behave identically to PrismaAdminRepository from a caller's point of
 * view — same return conventions, same thrown error — so AdminService can be
 * tested against it without special-casing.
 */
export class InMemoryAdminRepository implements AdminRepository {
  private readonly admins = new Map<number, Admin>();
  private sequence = 0;

  /** Fixed clock, so ordering is deterministic instead of depending on timing. */
  private now(): Date {
    this.sequence += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.sequence));
  }

  add(admin: NewAdmin): Promise<Admin> {
    if (this.admins.has(admin.telegramId)) {
      return Promise.reject(new AdminAlreadyExistsError(admin.telegramId));
    }

    const stored: Admin = {
      telegramId: admin.telegramId,
      name: admin.name,
      addedBy: admin.addedBy,
      addedAt: this.now(),
    };

    this.admins.set(stored.telegramId, stored);
    return Promise.resolve(stored);
  }

  remove(telegramId: number): Promise<boolean> {
    return Promise.resolve(this.admins.delete(telegramId));
  }

  findByTelegramId(telegramId: number): Promise<Admin | null> {
    return Promise.resolve(this.admins.get(telegramId) ?? null);
  }

  exists(telegramId: number): Promise<boolean> {
    return Promise.resolve(this.admins.has(telegramId));
  }

  list(): Promise<Admin[]> {
    const oldestFirst = [...this.admins.values()].sort(
      (a, b) => a.addedAt.getTime() - b.addedAt.getTime(),
    );
    return Promise.resolve(oldestFirst);
  }
}
