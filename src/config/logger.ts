import pino, { type Logger, type LoggerOptions } from 'pino';
import { config } from './config.js';

/**
 * Structured logger (CLAUDE.md §2).
 *
 * §7 forbids logging the bot token, the full DATABASE_URL or raw admin IDs.
 * Redaction is enforced here rather than trusted to every call site.
 */
const REDACTED_PATHS = [
  'botToken',
  'BOT_TOKEN',
  'token',
  'databaseUrl',
  'DATABASE_URL',
  'adminIds',
  'ADMIN_IDS',
  '*.botToken',
  '*.token',
  '*.databaseUrl',
  '*.adminIds',
  'err.config.botToken',
  'env.BOT_TOKEN',
  'env.DATABASE_URL',
  'env.ADMIN_IDS',
];

const options: LoggerOptions = {
  level: config.isProduction ? 'info' : 'debug',
  redact: {
    paths: REDACTED_PATHS,
    censor: '[redacted]',
  },
  base: { env: config.nodeEnv },
};

export const logger: Logger = config.isProduction
  ? pino(options)
  : pino({
      ...options,
      transport: {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
      },
    });
