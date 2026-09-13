import { describe, expect, it } from 'vitest';
import { buildPageKeyboard } from '../src/bot/handlers/admin/list-movies.handler.js';
import type { Movie, MoviePage } from '../src/types/movie.types.js';

function movie(code: string): Movie {
  return {
    id: `id-${code}`,
    code,
    title: `Kino ${code}`,
    rating: null,
    description: null,
    fileId: 'F',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

function page(overrides: Partial<MoviePage> = {}): MoviePage {
  return {
    movies: [movie('1')],
    total: 65,
    page: 2,
    pageSize: 10,
    totalPages: 7,
    ...overrides,
  };
}

/** The labels on each button, in order. */
function labels(keyboard: ReturnType<typeof buildPageKeyboard>): string[] {
  return (keyboard?.inline_keyboard.flat() ?? []).map((button) => button.text);
}

/** The callback payload each button carries, in order. */
function payloads(keyboard: ReturnType<typeof buildPageKeyboard>): (string | undefined)[] {
  return (keyboard?.inline_keyboard.flat() ?? []).map((button) =>
    'callback_data' in button ? button.callback_data : undefined,
  );
}

describe('buildPageKeyboard', () => {
  it('offers both directions in the middle of a list', () => {
    expect(labels(buildPageKeyboard(page()))).toEqual(['◀ Oldingi', '2/7', 'Keyingi ▶']);
  });

  it('points each arrow at the neighbouring page', () => {
    expect(payloads(buildPageKeyboard(page()))).toEqual(['list:1', 'list:noop', 'list:3']);
  });

  it('drops the back arrow on the first page', () => {
    // Telegram has no disabled state, so the only way to say "there is nothing
    // behind this" is to not offer a way back.
    expect(labels(buildPageKeyboard(page({ page: 1 })))).toEqual(['1/7', 'Keyingi ▶']);
  });

  it('drops the forward arrow on the last page', () => {
    expect(labels(buildPageKeyboard(page({ page: 7 })))).toEqual(['◀ Oldingi', '7/7']);
  });

  it('shows no keyboard at all when everything fits on one page', () => {
    expect(buildPageKeyboard(page({ page: 1, totalPages: 1, total: 5 }))).toBeUndefined();
  });

  it('shows no keyboard for an empty list', () => {
    expect(
      buildPageKeyboard(page({ movies: [], total: 0, page: 1, totalPages: 1 })),
    ).toBeUndefined();
  });

  it('never points at page zero or past the end', () => {
    for (const current of [1, 2, 6, 7]) {
      const targets = payloads(buildPageKeyboard(page({ page: current })))
        .filter((data): data is string => data !== undefined && data !== 'list:noop')
        .map((data) => Number(data.slice('list:'.length)));

      expect(targets.every((target) => target >= 1 && target <= 7)).toBe(true);
    }
  });

  it('labels the counter with the current position', () => {
    expect(labels(buildPageKeyboard(page({ page: 4, totalPages: 9 })))).toContain('4/9');
  });

  it('keeps callback data inside Telegram’s 64-byte limit', () => {
    // Page numbers are unbounded in principle; the payload must stay short.
    const huge = buildPageKeyboard(page({ page: 999_999, totalPages: 1_000_000 }));

    for (const data of payloads(huge)) {
      expect(Buffer.byteLength(data ?? '', 'utf8')).toBeLessThanOrEqual(64);
    }
  });
});
