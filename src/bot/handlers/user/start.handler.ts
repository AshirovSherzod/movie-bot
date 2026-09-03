import type { MiddlewareFn } from 'grammy';
import type { BotContext } from '../../../types/context.types.js';

const GREETING = [
  '👋 Salom!',
  '',
  'Kino olish uchun menga <b>6 xonali kodni</b> yuboring.',
  '',
  'Masalan: <code>123456</code>',
  '',
  'Kanalga obuna bo‘lish shart emas.',
].join('\n');

/**
 * Answers /start.
 *
 * Thin by design (CLAUDE.md §8): no service call, just the reply — there is no
 * business rule behind a greeting.
 */
export const startHandler: MiddlewareFn<BotContext> = async (ctx) => {
  await ctx.reply(GREETING, { parse_mode: 'HTML' });
};
