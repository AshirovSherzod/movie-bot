import { describe, expect, it } from 'vitest';
import { parseMovieCaption } from '../src/utils/caption-parser.util.js';

/** Unwraps a successful parse, failing loudly if it was not one. */
function parsed(caption: string) {
  const result = parseMovieCaption(caption);
  if (!result.ok) {
    throw new Error(`kutilmagan xato: ${result.problem}`);
  }
  return result.movie;
}

describe('parseMovieCaption', () => {
  describe('the common layout', () => {
    it('reads title, rating and description', () => {
      const movie = parsed('Interstellar\n8.6\nKosmosga sayohat haqida film.');

      expect(movie.title).toBe('Interstellar');
      expect(movie.rating).toBe('8.6');
      expect(movie.description).toBe('Kosmosga sayohat haqida film.');
    });

    it('keeps a multi-line description intact', () => {
      const movie = parsed('Interstellar\n8.6\nBirinchi qator.\nIkkinchi qator.');

      expect(movie.description).toBe('Birinchi qator.\nIkkinchi qator.');
    });

    it('accepts a title on its own', () => {
      const movie = parsed('Interstellar');

      expect(movie.title).toBe('Interstellar');
      expect(movie.rating).toBeNull();
      expect(movie.description).toBeNull();
    });
  });

  describe('rating detection', () => {
    it.each(['8', '8.6', '8,6', '10', '8.6/10', '7 / 10'])('reads %s as a rating', (line) => {
      expect(parsed(`Kino\n${line}`).rating).not.toBeNull();
    });

    it('normalises a comma to a dot, so 8,6 and 8.6 are stored alike', () => {
      expect(parsed('Kino\n8,6').rating).toBe('8.6');
    });

    it('treats a second line that is not a number as description', () => {
      const movie = parsed('Interstellar\nKosmosga sayohat haqida film.');

      expect(movie.rating).toBeNull();
      expect(movie.description).toBe('Kosmosga sayohat haqida film.');
    });

    it.each([
      ['a sentence starting with a year', '2014-yilda chiqqan film'],
      ['a sentence', 'Juda zo‘r kino'],
      ['a number inside a sentence', '8.6 ball oldi bu film'],
    ])('does not mistake %s for a rating', (_label, second) => {
      const movie = parsed(`Kino\n${second}`);

      expect(movie.rating).toBeNull();
      expect(movie.description).toBe(second);
    });

    it('only consumes the rating line, leaving the rest as description', () => {
      const movie = parsed('Kino\n8.6\nTavsif');

      expect(movie.rating).toBe('8.6');
      expect(movie.description).toBe('Tavsif');
    });
  });

  describe('untidy input', () => {
    it('ignores blank lines between fields', () => {
      const movie = parsed('Interstellar\n\n8.6\n\nTavsif');

      expect(movie.rating).toBe('8.6');
      expect(movie.description).toBe('Tavsif');
    });

    it('ignores a trailing newline', () => {
      expect(parsed('Interstellar\n').title).toBe('Interstellar');
    });

    it('trims each line', () => {
      const movie = parsed('  Interstellar  \n  8.6  \n  Tavsif  ');

      expect(movie.title).toBe('Interstellar');
      expect(movie.rating).toBe('8.6');
      expect(movie.description).toBe('Tavsif');
    });

    it('handles Windows line endings', () => {
      const movie = parsed('Interstellar\r\n8.6\r\nTavsif');

      expect(movie.title).toBe('Interstellar');
      expect(movie.rating).toBe('8.6');
    });
  });

  describe('rejections', () => {
    it.each([
      ['empty', ''],
      ['whitespace only', '   \n  \n '],
      ['newlines only', '\n\n\n'],
    ])('rejects %s', (_label, caption) => {
      const result = parseMovieCaption(caption);

      expect(result.ok).toBe(false);
    });

    it('rejects a title beyond the length limit', () => {
      const result = parseMovieCaption('T'.repeat(201));

      expect(result.ok).toBe(false);
    });

    it('rejects a description beyond the length limit', () => {
      const result = parseMovieCaption(`Kino\n${'D'.repeat(701)}`);

      expect(result.ok).toBe(false);
    });

    it('explains what to fix rather than only that it failed', () => {
      const result = parseMovieCaption('');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.problem.length).toBeGreaterThan(0);
      }
    });
  });
});
