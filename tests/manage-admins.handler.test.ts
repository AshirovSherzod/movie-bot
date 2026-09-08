import { describe, expect, it } from 'vitest';
import { resolveTarget } from '../src/bot/handlers/admin/manage-admins.handler.js';
import type { BotContext } from '../src/types/context.types.js';
import { InvalidCommandError, UnknownForwardOriginError } from '../src/utils/errors.util.js';

/** A message the superadmin sent while the bot was waiting for a target. */
function messageContext(message: unknown): BotContext {
  return { update: { update_id: 1 }, from: { id: 111 }, message } as unknown as BotContext;
}

function forwardedFrom(user: { id: number; first_name?: string; last_name?: string }): BotContext {
  return messageContext({
    forward_origin: { type: 'user', sender_user: user },
  });
}

describe('resolveTarget', () => {
  describe('from a forwarded message', () => {
    it('takes the id and the full name', () => {
      const target = resolveTarget(forwardedFrom({ id: 555, first_name: 'Aziz', last_name: 'Q' }));

      expect(target).toEqual({ telegramId: 555, name: 'Aziz Q' });
    });

    it('accepts a first name alone', () => {
      expect(resolveTarget(forwardedFrom({ id: 555, first_name: 'Aziz' })).name).toBe('Aziz');
    });

    it('falls back to no name when Telegram supplies none', () => {
      expect(resolveTarget(forwardedFrom({ id: 555 })).name).toBeNull();
    });

    it('handles ids beyond a 32-bit integer', () => {
      // Telegram ids outgrew 2^31 — the reason the column is a bigint.
      const target = resolveTarget(forwardedFrom({ id: 7_123_456_789, first_name: 'Big' }));

      expect(target.telegramId).toBe(7_123_456_789);
    });

    it('explains itself when the sender is hidden', () => {
      // Telegram reports a hidden_user origin when the person opted out of
      // being named in forwards; there is no id to appoint.
      const ctx = messageContext({
        forward_origin: { type: 'hidden_user', sender_user_name: 'Aziz' },
      });

      const error = captureErrorSync(() => resolveTarget(ctx));

      expect(error).toBeInstanceOf(UnknownForwardOriginError);
      expect((error as UnknownForwardOriginError).userMessage).toContain('ID');
    });

    it('rejects a forward from a channel rather than a person', () => {
      const ctx = messageContext({
        forward_origin: { type: 'channel', chat: { id: -100, title: 'Kino' } },
      });

      expect(captureErrorSync(() => resolveTarget(ctx))).toBeInstanceOf(UnknownForwardOriginError);
    });
  });

  describe('from a typed id', () => {
    it('accepts a plain number', () => {
      expect(resolveTarget(messageContext({ text: '987654321' }))).toEqual({
        telegramId: 987654321,
        name: null,
      });
    });

    it('tolerates surrounding whitespace', () => {
      expect(resolveTarget(messageContext({ text: '  555  ' })).telegramId).toBe(555);
    });

    it.each([
      ['letters', 'aziz'],
      ['mixed', '123abc'],
      ['a username', '@aziz'],
      ['empty', ''],
      ['whitespace only', '   '],
      ['negative', '-555'],
      ['zero', '0'],
      ['decimal', '55.5'],
      ['beyond a safe integer', '99999999999999999999'],
    ])('rejects %s', (_label, text) => {
      const error = captureErrorSync(() => resolveTarget(messageContext({ text })));

      expect(error).toBeInstanceOf(InvalidCommandError);
    });

    it('tells the superadmin both ways of naming someone', () => {
      const error = captureErrorSync(() => resolveTarget(messageContext({ text: 'aziz' })));

      const message = (error as InvalidCommandError).userMessage;
      expect(message).toContain('forward');
      expect(message).toContain('ID');
    });
  });

  it('rejects a message carrying neither a forward nor text', () => {
    const ctx = messageContext({ video: { file_id: 'F' } });

    expect(captureErrorSync(() => resolveTarget(ctx))).toBeInstanceOf(InvalidCommandError);
  });
});

/** resolveTarget is synchronous, so captureError's promise form does not fit. */
function captureErrorSync(run: () => unknown): unknown {
  try {
    run();
    return undefined;
  } catch (error) {
    return error;
  }
}
