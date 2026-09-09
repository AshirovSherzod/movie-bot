import { z } from 'zod';
import { envSchema, type NodeEnv } from './env.schema.js';

/**
 * Typed, validated configuration — loaded once at boot (CLAUDE.md §7).
 *
 * Importing this module either yields a valid config or terminates the process.
 * Nothing downstream has to re-check whether a variable is present.
 */
export interface Config {
  readonly botToken: string;
  readonly databaseUrl: string;
  /**
   * The one account that may appoint and remove admins.
   *
   * Kept in configuration rather than the database on purpose: it is the root
   * of trust, and a row can be deleted or lost with the database, which would
   * leave nobody able to manage the bot.
   */
  readonly superadminId: number;
  /**
   * True when SUPERADMIN_ID was absent and the first ADMIN_IDS entry was used
   * instead, so boot can say so out loud.
   */
  readonly superadminFromFallback: boolean;
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
}

/** Exported separately from `config` so tests can feed it a fake environment. */
export function parseConfig(source: Record<string, string | undefined>): Config {
  const env = envSchema.parse(source);

  // ADMIN_IDS is ordered as written, so the first entry is the account that was
  // already running the bot before roles existed — the right one to inherit
  // the superadmin seat when SUPERADMIN_ID has not been set yet.
  const [firstAdminId] = [...env.ADMIN_IDS];
  const superadminId = env.SUPERADMIN_ID ?? firstAdminId;

  if (superadminId === undefined) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: ['SUPERADMIN_ID'],
        message: 'SUPERADMIN_ID is required. Set it to the Telegram ID that manages the bot.',
      },
    ]);
  }

  return Object.freeze({
    botToken: env.BOT_TOKEN,
    databaseUrl: env.DATABASE_URL,
    superadminId,
    superadminFromFallback: env.SUPERADMIN_ID === undefined,
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    isDevelopment: env.NODE_ENV === 'development',
    isTest: env.NODE_ENV === 'test',
  });
}

/** Renders zod issues as a readable list. Never echoes the offending value. */
function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const variable = issue.path.join('.') || '(root)';
      return `  - ${variable}: ${issue.message}`;
    })
    .join('\n');
}

function loadConfig(): Config {
  try {
    return parseConfig(process.env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      // The logger depends on config, so it does not exist yet — console is the
      // only channel available this early. See the eslint override for src/config.
      console.error(
        `Invalid environment configuration:\n${formatIssues(error)}\n\n` +
          `Copy .env.example to .env and fill in the missing values.`,
      );
      process.exit(1);
    }
    throw error;
  }
}

export const config: Config = loadConfig();
