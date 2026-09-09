import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config/config.js';

const VALID_TOKEN = '123456789:AAFtesttesttesttesttesttesttesttest';

function env(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    BOT_TOKEN: VALID_TOKEN,
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    ADMIN_IDS: '111,222',
    NODE_ENV: 'test',
    ...overrides,
  };
}

describe('superadmin resolution', () => {
  it('uses SUPERADMIN_ID when it is set', () => {
    const config = parseConfig(env({ SUPERADMIN_ID: '777' }));

    expect(config.superadminId).toBe(777);
    expect(config.superadminFromFallback).toBe(false);
  });

  it('falls back to the first ADMIN_IDS entry and says so', () => {
    // An existing deployment must not refuse to boot the moment SUPERADMIN_ID
    // is introduced, so the account already running the bot inherits the seat.
    const config = parseConfig(env());

    expect(config.superadminId).toBe(111);
    expect(config.superadminFromFallback).toBe(true);
  });

  it('works with SUPERADMIN_ID alone, with no ADMIN_IDS at all', () => {
    // The end state the documentation describes: admins live in the database,
    // so a deployment that has set SUPERADMIN_ID drops ADMIN_IDS entirely.
    // Requiring it here once put the bot into a restart loop.
    const config = parseConfig(env({ SUPERADMIN_ID: '777', ADMIN_IDS: undefined }));

    expect(config.superadminId).toBe(777);
    expect(config.superadminFromFallback).toBe(false);
  });

  it('works with SUPERADMIN_ID and an empty ADMIN_IDS', () => {
    expect(parseConfig(env({ SUPERADMIN_ID: '777', ADMIN_IDS: '' })).superadminId).toBe(777);
  });

  it('refuses to boot when neither is set, and names the variable to add', () => {
    try {
      parseConfig(env({ ADMIN_IDS: undefined }));
      expect.unreachable('should have thrown');
    } catch (error) {
      const issues = (error as { issues: { message: string }[] }).issues;
      expect(issues.some((issue) => issue.message.includes('SUPERADMIN_ID'))).toBe(true);
    }
  });

  it('takes the first entry, not an arbitrary one', () => {
    expect(parseConfig(env({ ADMIN_IDS: '333,111,222' })).superadminId).toBe(333);
  });

  it('prefers SUPERADMIN_ID even when it is not among ADMIN_IDS', () => {
    expect(parseConfig(env({ SUPERADMIN_ID: '999' })).superadminId).toBe(999);
  });

  it('accepts an id beyond a 32-bit integer', () => {
    expect(parseConfig(env({ SUPERADMIN_ID: '7123456789' })).superadminId).toBe(7_123_456_789);
  });

  it('tolerates surrounding whitespace', () => {
    expect(parseConfig(env({ SUPERADMIN_ID: '  777  ' })).superadminId).toBe(777);
  });

  it.each([
    ['a name', 'aziz'],
    ['a list', '111,222'],
    ['zero', '0'],
    ['negative', '-5'],
    ['a decimal', '77.5'],
  ])('rejects %s', (_label, value) => {
    expect(() => parseConfig(env({ SUPERADMIN_ID: value }))).toThrow();
  });
});

describe('the rest of the config', () => {
  it('still requires the other variables', () => {
    expect(() => parseConfig(env({ BOT_TOKEN: '' }))).toThrow();
    expect(() => parseConfig(env({ DATABASE_URL: 'mysql://x' }))).toThrow();
  });

  it('reports every problem at once rather than the first', () => {
    try {
      parseConfig(env({ BOT_TOKEN: '', DATABASE_URL: 'mysql://x' }));
      expect.unreachable('should have thrown');
    } catch (error) {
      const issues = (error as { issues: unknown[] }).issues;
      expect(issues.length).toBeGreaterThan(1);
    }
  });

  it('freezes the result so nothing can rewrite it later', () => {
    const config = parseConfig(env({ SUPERADMIN_ID: '777' }));

    expect(Object.isFrozen(config)).toBe(true);
  });
});
