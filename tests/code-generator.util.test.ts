import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_CODE_LENGTH,
  MIN_CODE_LENGTH,
  MOVIE_CODE_PATTERN,
  isMovieCode,
  pickRandom,
  randomCodeInTier,
  tierFor,
} from '../src/utils/code-generator.util.js';

const cryptoMocks = vi.hoisted(() => ({ randomInt: vi.fn() }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, randomInt: cryptoMocks.randomInt };
});

afterEach(() => {
  vi.restoreAllMocks();
  cryptoMocks.randomInt.mockReset();
});

/** Restores the real implementation for tests that need genuine randomness. */
async function useRealRandomInt(): Promise<void> {
  const { randomInt } = await vi.importActual<typeof import('node:crypto')>('node:crypto');
  cryptoMocks.randomInt.mockImplementation(randomInt);
}

describe('tierFor', () => {
  it('starts at 1, not 0 — a code of 0 reads as a mistake', () => {
    expect(tierFor(1)).toEqual({ length: 1, min: 1, max: 9, size: 9 });
  });

  it.each([
    [2, 10, 99, 90],
    [3, 100, 999, 900],
    [4, 1000, 9999, 9000],
  ])('tier %i spans %i–%i', (length, min, max, size) => {
    expect(tierFor(length)).toEqual({ length, min, max, size });
  });

  it('never overlaps with the next tier', () => {
    for (let length = MIN_CODE_LENGTH; length < 6; length += 1) {
      expect(tierFor(length).max + 1).toBe(tierFor(length + 1).min);
    }
  });

  it('produces codes of exactly the requested length', () => {
    for (let length = MIN_CODE_LENGTH; length <= 6; length += 1) {
      const tier = tierFor(length);
      expect(String(tier.min)).toHaveLength(length);
      expect(String(tier.max)).toHaveLength(length);
    }
  });
});

describe('randomCodeInTier', () => {
  it('asks for the whole tier range, so both ends are reachable', async () => {
    await useRealRandomInt();

    randomCodeInTier(tierFor(2));

    expect(cryptoMocks.randomInt).toHaveBeenCalledWith(10, 100);
  });

  it('returns the bounds without padding', () => {
    cryptoMocks.randomInt.mockReturnValue(1);
    expect(randomCodeInTier(tierFor(1))).toBe('1');

    cryptoMocks.randomInt.mockReturnValue(9);
    expect(randomCodeInTier(tierFor(1))).toBe('9');
  });

  it('uses crypto.randomInt, never Math.random (CLAUDE.md §7)', async () => {
    await useRealRandomInt();
    const mathRandom = vi.spyOn(Math, 'random');

    randomCodeInTier(tierFor(3));

    expect(cryptoMocks.randomInt).toHaveBeenCalledTimes(1);
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('stays inside the tier across many draws', async () => {
    await useRealRandomInt();
    const tier = tierFor(2);

    for (let i = 0; i < 200; i += 1) {
      const value = Number(randomCodeInTier(tier));
      expect(value).toBeGreaterThanOrEqual(tier.min);
      expect(value).toBeLessThanOrEqual(tier.max);
    }
  });

  it('does not hand out consecutive codes', async () => {
    await useRealRandomInt();
    const tier = tierFor(3);

    const drawn = Array.from({ length: 20 }, () => Number(randomCodeInTier(tier)));
    const consecutive = drawn.slice(1).filter((value, i) => value === (drawn[i] ?? 0) + 1);

    // A sequential generator would make every pair consecutive.
    expect(consecutive.length).toBeLessThan(5);
  });
});

describe('pickRandom', () => {
  it('returns undefined for an empty list rather than throwing', () => {
    // Explicit type argument: an empty literal would infer `never`.
    expect(pickRandom<string>([])).toBeUndefined();
  });

  it('picks by index from the full range', () => {
    cryptoMocks.randomInt.mockReturnValue(2);

    expect(pickRandom(['a', 'b', 'c'])).toBe('c');
    expect(cryptoMocks.randomInt).toHaveBeenCalledWith(0, 3);
  });

  it('can return every element', async () => {
    await useRealRandomInt();
    const seen = new Set<string>();

    for (let i = 0; i < 200; i += 1) {
      const value = pickRandom(['a', 'b', 'c']);
      if (value !== undefined) seen.add(value);
    }

    expect(seen.size).toBe(3);
  });
});

describe('isMovieCode', () => {
  it.each(['1', '9', '42', '317', '123456'])('accepts %s', (value) => {
    expect(isMovieCode(value)).toBe(true);
  });

  it('still accepts legacy six-digit codes with leading zeros', () => {
    // Codes generated before short codes existed are zero-padded and must keep
    // working — the movies behind them were already shared.
    expect(isMovieCode('000007')).toBe(true);
  });

  it.each([
    ['letters', 'salom'],
    ['mixed', '12ab'],
    ['leading space', ' 42'],
    ['trailing newline', '42\n'],
    ['empty', ''],
    ['sign', '+42'],
    ['decimal', '4.2'],
    ['too long', '1'.repeat(MAX_CODE_LENGTH + 1)],
  ])('rejects %s', (_label, value) => {
    expect(isMovieCode(value)).toBe(false);
  });

  it('agrees with the exported pattern', () => {
    expect(MOVIE_CODE_PATTERN.test('42')).toBe(isMovieCode('42'));
  });
});
