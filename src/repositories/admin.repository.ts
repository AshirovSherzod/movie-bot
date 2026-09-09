import type { Admin, NewAdmin } from '../types/admin.types.js';

/**
 * Persistence contract for appointed admins (CLAUDE.md §3, §4).
 *
 * Narrow and entity-specific, kept separate from MovieRepository rather than
 * merged into one database interface (§4, Interface Segregation).
 *
 * The superadmin never appears here — it comes from configuration — so nothing
 * in this contract can grant or revoke it.
 *
 * "Not found" conventions are part of the contract, not an implementation
 * detail: `remove` returns false rather than throwing, and `findByTelegramId`
 * returns null.
 */
export interface AdminRepository {
  /**
   * Appoints someone.
   *
   * @throws AdminAlreadyExistsError if the id is already appointed.
   */
  add(admin: NewAdmin): Promise<Admin>;

  /** @returns `true` if someone was removed, `false` if the id matched nothing. */
  remove(telegramId: number): Promise<boolean>;

  findByTelegramId(telegramId: number): Promise<Admin | null>;

  /** Cheaper than a full read when only the permission check matters. */
  exists(telegramId: number): Promise<boolean>;

  /** Oldest first, so the list reads as the order people were appointed. */
  list(): Promise<Admin[]>;
}
