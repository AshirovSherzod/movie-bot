import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MOVIE_CODE_LENGTH,
  MOVIE_CODE_PATTERN,
  generateMovieCode,
  isMovieCode,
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

/** Lets the real implementation through unless a test overrides it. */
function useRealRandomInt(): void {
  cryptoMocks.randomInt.mockImplementation((min: number, max: number) =>
    Math.floor(min + (max - min) / 2),
  );
}

describe('generateMovieCode', () => {
  it('returns exactly 6 digits', () => {
    useRealRandomInt();
    expect(generateMovieCode()).toMatch(MOVIE_CODE_PATTERN);
  });

  it('zero-pads small values instead of returning a short code', () => {
    cryptoMocks.randomInt.mockReturnValue(7);
    expect(generateMovieCode()).toBe('000007');
  });

  it('keeps the largest possible value at 6 digits', () => {
    cryptoMocks.randomInt.mockReturnValue(999_999);
    expect(generateMovieCode()).toBe('999999');
  });

  it('asks for the full 6-digit range, so 000000 and 999999 are both reachable', () => {
    useRealRandomInt();
    generateMovieCode();
    expect(cryptoMocks.randomInt).toHaveBeenCalledWith(0, 1_000_000);
  });

  it('uses crypto.randomInt, never Math.random (CLAUDE.md §7)', () => {
    useRealRandomInt();
    const mathRandom = vi.spyOn(Math, 'random');

    generateMovieCode();

    expect(cryptoMocks.randomInt).toHaveBeenCalledTimes(1);
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('produces varied codes across many calls', async () => {
    const { randomInt } = await vi.importActual<typeof import('node:crypto')>('node:crypto');
    cryptoMocks.randomInt.mockImplementation(randomInt);

    const codes = new Set(Array.from({ length: 500 }, () => generateMovieCode()));

    // 500 draws from 1,000,000 values: a handful of collisions is fine,
    // a constant generator would collapse this to 1.
    expect(codes.size).toBeGreaterThan(490);
    for (const code of codes) {
      expect(code).toHaveLength(MOVIE_CODE_LENGTH);
    }
  });
});

describe('isMovieCode', () => {
  it.each(['000000', '123456', '999999'])('accepts %s', (value) => {
    expect(isMovieCode(value)).toBe(true);
  });

  it.each([
    ['too short', '12345'],
    ['too long', '1234567'],
    ['letters', '12345a'],
    ['leading space', ' 123456'],
    ['trailing newline', '123456\n'],
    ['empty', ''],
    ['sign', '+12345'],
  ])('rejects %s', (_label, value) => {
    expect(isMovieCode(value)).toBe(false);
  });
});
