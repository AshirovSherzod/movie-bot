import type { BotContext } from '../../src/types/context.types.js';

export interface FakeContextOptions {
  readonly telegramId?: number | undefined;
  readonly text?: string;
  readonly updateId?: number;
  /** Makes ctx.reply reject, to exercise delivery failures. */
  readonly replyFails?: boolean;
}

export interface FakeContext {
  ctx: BotContext;
  replies: string[];
}

/**
 * A minimal stand-in for grammY's Context.
 *
 * Middlewares only touch a few fields, so a hand-built object keeps the tests
 * readable and avoids constructing a real Bot and Api just to assert on a reply.
 */
export function fakeContext(options: FakeContextOptions = {}): FakeContext {
  const replies: string[] = [];
  const telegramId = 'telegramId' in options ? options.telegramId : 42;

  const ctx = {
    update: { update_id: options.updateId ?? 1 },
    from: telegramId === undefined ? undefined : { id: telegramId, is_bot: false, first_name: 'T' },
    message: options.text === undefined ? undefined : { text: options.text },
    reply: (text: string): Promise<void> => {
      if (options.replyFails === true) {
        return Promise.reject(new Error('bot was blocked by the user'));
      }
      replies.push(text);
      return Promise.resolve();
    },
  } as unknown as BotContext;

  return { ctx, replies };
}
