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
  log: ['warn', 'error'],
});

/** Closes the pool so the process can exit cleanly on SIGINT/SIGTERM. */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
