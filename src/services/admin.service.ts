import type { AdminRepository } from '../repositories/admin.repository.js';
import type { Admin, Role } from '../types/admin.types.js';
import {
  AdminNotFoundError,
  CannotModifySuperadminError,
  NotSuperadminError,
} from '../utils/errors.util.js';

/**
 * Who may do what (CLAUDE.md §3).
 *
 * Two levels above an ordinary user:
 *
 * - **superadmin** — exactly one, taken from configuration. Everything.
 * - **admin** — appointed through the bot, stored in the database. Uploads and
 *   edits movies, but cannot delete them and cannot appoint anyone.
 *
 * The superadmin id is injected rather than read from config here, so the rules
 * can be tested without an environment and so no handler is tempted to compare
 * ids for itself.
 *
 * The superadmin deliberately lives outside the admin table. It is the root of
 * trust: if it were a row, deleting that row — or losing the database — would
 * leave nobody able to manage the bot at all.
 */
export class AdminService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly superadminId: number,
  ) {}

  isSuperadmin(telegramId: number | undefined): boolean {
    return telegramId !== undefined && telegramId === this.superadminId;
  }

  /** True for the superadmin as well — it outranks an appointed admin. */
  async isAdmin(telegramId: number | undefined): Promise<boolean> {
    if (telegramId === undefined) {
      return false;
    }
    if (this.isSuperadmin(telegramId)) {
      return true;
    }
    return await this.admins.exists(telegramId);
  }

  async roleOf(telegramId: number | undefined): Promise<Role> {
    if (this.isSuperadmin(telegramId)) {
      return 'superadmin';
    }
    return (await this.isAdmin(telegramId)) ? 'admin' : 'user';
  }

  /**
   * Appoints someone.
   *
   * Only the superadmin may call this, and the check lives here rather than
   * only in middleware so the rule holds however the service is reached.
   *
   * @throws NotSuperadminError if the caller is not the superadmin.
   * @throws CannotModifySuperadminError when the target is the superadmin.
   * @throws AdminAlreadyExistsError if they are already appointed.
   */
  async addAdmin(input: { telegramId: number; name: string | null; by: number }): Promise<Admin> {
    this.assertSuperadmin(input.by);

    if (this.isSuperadmin(input.telegramId)) {
      // Appointing the superadmin would record a weaker role for someone who
      // already outranks it — confusing rather than harmful, so it is refused.
      throw new CannotModifySuperadminError();
    }

    return await this.admins.add({
      telegramId: input.telegramId,
      name: input.name,
      addedBy: input.by,
    });
  }

  /**
   * Removes an appointed admin and returns who was removed, so the reply can
   * name them rather than only confirming that something happened.
   *
   * @throws AdminNotFoundError if nobody carries this id.
   */
  async removeAdmin(input: { telegramId: number; by: number }): Promise<Admin> {
    this.assertSuperadmin(input.by);

    if (this.isSuperadmin(input.telegramId)) {
      throw new CannotModifySuperadminError();
    }

    const admin = await this.admins.findByTelegramId(input.telegramId);
    if (admin === null) {
      throw new AdminNotFoundError(input.telegramId);
    }

    await this.admins.remove(input.telegramId);
    return admin;
  }

  /** Appointed admins only — the superadmin is not among them. */
  async listAdmins(): Promise<Admin[]> {
    return await this.admins.list();
  }

  private assertSuperadmin(telegramId: number): void {
    if (!this.isSuperadmin(telegramId)) {
      throw new NotSuperadminError(telegramId);
    }
  }
}
