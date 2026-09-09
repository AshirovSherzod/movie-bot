import { z } from 'zod';

/**
 * Shape of the process environment (CLAUDE.md §9).
 *
 * This module only describes and validates the environment — it never reads
 * `process.env` itself, so it stays trivially testable.
 */

/** Telegram tokens look like `123456789:AAF-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`. */
const BOT_TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{30,}$/;

const botToken = z
  .string()
  .regex(BOT_TOKEN_PATTERN, 'BOT_TOKEN must look like "123456789:AA...". Get one from @BotFather.');

const databaseUrl = z
  .string()
  .refine(
    (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
    'DATABASE_URL must be a PostgreSQL connection string (postgresql://...).',
  );

/**
 * Legacy admin Telegram IDs, comma-separated.
 *
 * Optional, and only read as a fallback for SUPERADMIN_ID. Admins now live in
 * the database, so a deployment that has set SUPERADMIN_ID should be able to
 * drop this variable entirely — which is exactly what requiring it here would
 * have prevented.
 */
const adminIds = z
  .string()
  .optional()
  .transform((value, ctx): Set<number> => {
    const entries = (value ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);

    const ids = new Set<number>();
    for (const entry of entries) {
      const id = Number(entry);
      if (!Number.isInteger(id) || id <= 0) {
        ctx.addIssue({
          code: 'custom',
          message: `ADMIN_IDS contains "${entry}", which is not a positive integer Telegram ID.`,
        });
        return z.NEVER;
      }
      ids.add(id);
    }

    return ids;
  });

/**
 * `test` is not in CLAUDE.md §9, but vitest sets NODE_ENV=test automatically;
 * rejecting it would make the config layer unusable from tests.
 */
const nodeEnv = z.enum(['development', 'production', 'test']).default('development');

/**
 * The single superadmin (CLAUDE.md §7).
 *
 * Optional in the schema only so an existing deployment does not refuse to boot
 * the moment this variable is introduced; `config` falls back to the first
 * ADMIN_IDS entry and logs that it did. Once the variable is set everywhere,
 * the fallback can go.
 */
const superadminId = z
  .string()
  .transform((value, ctx): number => {
    const id = Number(value.trim());
    if (!Number.isInteger(id) || id <= 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'SUPERADMIN_ID must be a single positive integer Telegram ID.',
      });
      return z.NEVER;
    }
    return id;
  })
  .optional();

export const envSchema = z.object({
  BOT_TOKEN: botToken,
  DATABASE_URL: databaseUrl,
  ADMIN_IDS: adminIds,
  SUPERADMIN_ID: superadminId,
  NODE_ENV: nodeEnv,
});

export type Env = z.infer<typeof envSchema>;
export type NodeEnv = Env['NODE_ENV'];
