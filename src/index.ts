import { createBot } from './bot/bot.js';
import { config } from './config/config.js';
import { logger } from './config/logger.js';
import { disconnectDatabase, prisma } from './db/client.js';
import { PrismaAdminRepository } from './repositories/prisma-admin.repository.js';
import { PrismaMovieRepository } from './repositories/prisma-movie.repository.js';
import { AdminService } from './services/admin.service.js';
import { MovieService } from './services/movie.service.js';

/**
 * Entry point: build the object graph, start polling, shut down cleanly.
 *
 * This is the only place that knows which repository implementation is in use.
 * Everything below it depends on the interface (CLAUDE.md §4), which is what
 * lets the service be tested against an in-memory store.
 *
 * Long polling (§2) means one long-lived worker with no HTTP surface — nothing
 * to expose and no port to bind.
 */

/** How long a shutdown may take before the process is killed anyway. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

const movieRepository = new PrismaMovieRepository(prisma);
const movieService = new MovieService(movieRepository);

const adminRepository = new PrismaAdminRepository(prisma);
const adminService = new AdminService(adminRepository, config.superadminId);

if (config.superadminFromFallback) {
  // Worth saying out loud: the seat was inherited from ADMIN_IDS rather than
  // chosen, and the fallback is meant to be temporary.
  logger.warn('SUPERADMIN_ID is not set — falling back to the first ADMIN_IDS entry');
}

const bot = createBot({
  token: config.botToken,
  adminService,
  movieService,
});

/** Anything that escapes the error middleware still must not kill the process. */
bot.catch(({ error, ctx }) => {
  logger.error({ err: error, updateId: ctx.update.update_id }, 'error escaped the middleware');
});

let shuttingDown = false;

/**
 * Stops polling, then releases the connection pool.
 *
 * The guard matters on a small server: a second SIGTERM while the first
 * shutdown is still draining would disconnect the database out from under an
 * in-flight reply. The timer matters for the same reason in reverse — if
 * draining stalls, the container must still exit rather than wait for a kill.
 */
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  logger.info({ signal }, 'shutting down');

  const forced = setTimeout(() => {
    logger.warn({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, 'shutdown timed out, exiting anyway');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  // Do not let the timer itself hold the event loop open.
  forced.unref();

  try {
    await bot.stop();
    await disconnectDatabase();
    logger.info('shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, 'shutdown failed');
    process.exit(1);
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void shutdown(signal);
  });
}

/**
 * Fails fast when the database is unreachable (CLAUDE.md §7).
 *
 * Without this the bot would start polling and look healthy while every lookup
 * failed, which reads to a user as the bot being broken at random rather than
 * being down. Uses the query builder rather than raw SQL, per §7.
 */
try {
  await prisma.movie.count();
} catch (error) {
  logger.error({ err: error }, 'cannot reach the database — refusing to start');
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
}

await bot.start({
  // Only these update types are used, so Telegram is asked for nothing else.
  // Buttons arrive as callback queries, so admin management needs them too.
  allowed_updates: ['message', 'callback_query'],
  onStart: (botInfo) => {
    logger.info({ username: botInfo.username, env: config.nodeEnv }, 'bot started');
  },
});
