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
  readonly adminIds: ReadonlySet<number>;
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
}

/** Exported separately from `config` so tests can feed it a fake environment. */
export function parseConfig(source: Record<string, string | undefined>): Config {
  const env = envSchema.parse(source);

  return Object.freeze({
    botToken: env.BOT_TOKEN,
    databaseUrl: env.DATABASE_URL,
    adminIds: env.ADMIN_IDS,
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
