import { beforeEach, describe, expect, it } from 'vitest';
import { AdminService } from '../src/services/admin.service.js';
import {
  AdminAlreadyExistsError,
  AdminNotFoundError,
  CannotModifySuperadminError,
  NotSuperadminError,
} from '../src/utils/errors.util.js';
import { InMemoryAdminRepository } from './helpers/in-memory-admin.repository.js';

const SUPERADMIN = 111;
const APPOINTED = 222;
const STRANGER = 999;

describe('AdminService', () => {
  let repository: InMemoryAdminRepository;
  let service: AdminService;

  beforeEach(() => {
    repository = new InMemoryAdminRepository();
    service = new AdminService(repository, SUPERADMIN);
  });

  const appoint = async (telegramId: number, name: string | null = 'Aziz'): Promise<void> => {
    await service.addAdmin({ telegramId, name, by: SUPERADMIN });
  };

  describe('roles', () => {
    it('recognises the superadmin', () => {
      expect(service.isSuperadmin(SUPERADMIN)).toBe(true);
      expect(service.isSuperadmin(APPOINTED)).toBe(false);
      expect(service.isSuperadmin(undefined)).toBe(false);
    });

    it('counts the superadmin as an admin too', async () => {
      expect(await service.isAdmin(SUPERADMIN)).toBe(true);
    });

    it('counts an appointed admin as an admin', async () => {
      await appoint(APPOINTED);

      expect(await service.isAdmin(APPOINTED)).toBe(true);
    });

    it('counts everyone else as a user', async () => {
      expect(await service.isAdmin(STRANGER)).toBe(false);
      expect(await service.isAdmin(undefined)).toBe(false);
    });

    it('reports the role by name', async () => {
      await appoint(APPOINTED);

      expect(await service.roleOf(SUPERADMIN)).toBe('superadmin');
      expect(await service.roleOf(APPOINTED)).toBe('admin');
      expect(await service.roleOf(STRANGER)).toBe('user');
      expect(await service.roleOf(undefined)).toBe('user');
    });
  });

  describe('addAdmin', () => {
    it('appoints someone and records who did it', async () => {
      const admin = await service.addAdmin({
        telegramId: APPOINTED,
        name: 'Aziz',
        by: SUPERADMIN,
      });

      expect(admin.telegramId).toBe(APPOINTED);
      expect(admin.name).toBe('Aziz');
      expect(admin.addedBy).toBe(SUPERADMIN);
      expect(admin.addedAt).toBeInstanceOf(Date);
    });

    it('accepts a missing name — a typed id reveals none', async () => {
      const admin = await service.addAdmin({ telegramId: APPOINTED, name: null, by: SUPERADMIN });

      expect(admin.name).toBeNull();
    });

    it('refuses anyone but the superadmin, even an appointed admin', async () => {
      await appoint(APPOINTED);

      await expect(
        service.addAdmin({ telegramId: STRANGER, name: null, by: APPOINTED }),
      ).rejects.toThrow(NotSuperadminError);
      expect(await service.isAdmin(STRANGER)).toBe(false);
    });

    it('refuses to appoint the superadmin — it already outranks the role', async () => {
      await expect(
        service.addAdmin({ telegramId: SUPERADMIN, name: null, by: SUPERADMIN }),
      ).rejects.toThrow(CannotModifySuperadminError);
    });

    it('refuses a second appointment of the same person', async () => {
      await appoint(APPOINTED);

      await expect(
        service.addAdmin({ telegramId: APPOINTED, name: null, by: SUPERADMIN }),
      ).rejects.toThrow(AdminAlreadyExistsError);
    });

    it('stores nothing when the caller is refused', async () => {
      await service
        .addAdmin({ telegramId: STRANGER, name: null, by: STRANGER })
        .catch(() => undefined);

      expect(await repository.list()).toEqual([]);
    });
  });

  describe('removeAdmin', () => {
    beforeEach(async () => {
      await appoint(APPOINTED);
    });

    it('removes them and names who went', async () => {
      const removed = await service.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });

      expect(removed.name).toBe('Aziz');
      expect(await service.isAdmin(APPOINTED)).toBe(false);
    });

    it('refuses anyone but the superadmin', async () => {
      await expect(service.removeAdmin({ telegramId: APPOINTED, by: APPOINTED })).rejects.toThrow(
        NotSuperadminError,
      );
      expect(await service.isAdmin(APPOINTED)).toBe(true);
    });

    it('refuses to remove the superadmin', async () => {
      await expect(service.removeAdmin({ telegramId: SUPERADMIN, by: SUPERADMIN })).rejects.toThrow(
        CannotModifySuperadminError,
      );
      expect(service.isSuperadmin(SUPERADMIN)).toBe(true);
    });

    it('reports an unknown id rather than succeeding quietly', async () => {
      await expect(service.removeAdmin({ telegramId: STRANGER, by: SUPERADMIN })).rejects.toThrow(
        AdminNotFoundError,
      );
    });

    it('reports a second removal of the same person', async () => {
      await service.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });

      await expect(service.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN })).rejects.toThrow(
        AdminNotFoundError,
      );
    });

    it('lets someone be appointed again after removal', async () => {
      await service.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });
      await appoint(APPOINTED, 'Aziz again');

      expect(await service.isAdmin(APPOINTED)).toBe(true);
    });
  });

  describe('listAdmins', () => {
    it('is empty before anyone is appointed', async () => {
      expect(await service.listAdmins()).toEqual([]);
    });

    it('never includes the superadmin', async () => {
      await appoint(APPOINTED);

      const admins = await service.listAdmins();

      expect(admins.map((admin) => admin.telegramId)).toEqual([APPOINTED]);
    });

    it('lists oldest first, in the order they were appointed', async () => {
      await appoint(300, 'First');
      await appoint(400, 'Second');
      await appoint(500, 'Third');

      const admins = await service.listAdmins();

      expect(admins.map((admin) => admin.name)).toEqual(['First', 'Second', 'Third']);
    });
  });

  describe('the superadmin cannot be locked out', () => {
    it('stays superadmin with an empty admin table', async () => {
      expect(await service.isAdmin(SUPERADMIN)).toBe(true);
      expect(await service.roleOf(SUPERADMIN)).toBe('superadmin');
    });

    it('stays superadmin after every appointed admin is removed', async () => {
      await appoint(APPOINTED);
      await service.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });

      expect(service.isSuperadmin(SUPERADMIN)).toBe(true);
      expect(await service.listAdmins()).toEqual([]);
    });
  });
});
