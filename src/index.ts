import { Bot } from 'grammy';
import { config } from './config/config.js';
import { logger } from './config/logger.js';
import { disconnectDatabase } from './db/client.js';
import { AppError } from './utils/errors.util.js';

/**
 * Entry point: boot the bot, wire cross-cutting concerns, shut down cleanly.
 *
 * Long polling (CLAUDE.md §2) means this is a single long-lived worker with no
 * HTTP surface — nothing to expose, no port to bind.
 *
 * NOTE: no feature handlers are registered yet beyond /start. The process boots
 * and polls, but the bot answers nothing else until the service and handler
 * layers land.
 */
const bot = new Bot(config.botToken);

bot.command('start', async (ctx) => {
  await ctx.reply('Salom! Bu bot hozir ishlab chiqilmoqda — kino qidirish hali ishlamaydi.');
});

/**
 * Single error boundary (CLAUDE.md §8). Domain errors carry their own
 * user-facing text; anything else is a bug and must not leak internals.
 */
bot.catch(async ({ error, ctx }) => {
  if (error instanceof AppError) {
    logger.warn({ err: error, updateId: ctx.update.update_id }, 'domain error');
    await ctx.reply(error.userMessage).catch(() => undefined);
    return;
  }

  logger.error({ err: error, updateId: ctx.update.update_id }, 'unhandled error');
  await ctx.reply('Kutilmagan xatolik. Birozdan so‘ng urinib ko‘ring.').catch(() => undefined);
});

/** Railway sends SIGTERM on redeploy; finish in-flight work and release the pool. */
async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down');
  await bot.stop();
  await disconnectDatabase();
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void shutdown(signal);
  });
}

await bot.start({
  onStart: (botInfo) => {
    logger.info({ username: botInfo.username, env: config.nodeEnv }, 'bot started');
  },
});
