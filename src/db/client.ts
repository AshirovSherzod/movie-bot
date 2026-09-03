import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { config } from '../config/config.js';

/**
 * The single PrismaClient for the process.
 *
 * Prisma 7 connects through a driver adapter rather than reading a datasource
 * URL from the schema, so the connection string comes from the validated config
 * (CLAUDE.md §7) instead of from `process.env` directly.
 *
 * Long polling means one long-lived process, so one client and one pool is all
 * this scale needs — no pooling service, no per-request client.
 */
const adapter = new PrismaPg({ connectionString: config.databaseUrl });

export const prisma = new PrismaClient({
  adapter,
  // 'query' is left out even in development: it would echo movie codes into the
  // logs, and codes are the only thing protecting a movie (§7).
  //
  // 'error' is left out too. The repository catches P2025 deliberately — a
  // lookup for a code nobody owns is a normal outcome, not a fault — but Prisma
  // still prints it as an error, which would fill production logs with false
  // alarms. Failures that matter are rethrown and logged, with structure, by
  // the error middleware.
  log: ['warn'],
});

/** Closes the pool so the process can exit cleanly on SIGINT/SIGTERM. */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
