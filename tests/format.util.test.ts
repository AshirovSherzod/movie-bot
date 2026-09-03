import { describe, expect, it } from 'vitest';
import type { Movie, MoviePage } from '../src/types/movie.types.js';
import {
  escapeHtml,
  formatMovieCaption,
  formatMovieDetail,
  formatMovieList,
} from '../src/utils/format.util.js';

function movie(overrides: Partial<Movie> = {}): Movie {
  return {
    id: 'id-1',
    code: '123456',
    title: 'Interstellar',
    rating: '8.6',
    description: 'A team travels through a wormhole.',
    fileId: 'FILE',
    createdAt: new Date('2026-01-15T10:00:00.000Z'),
    updatedAt: new Date('2026-01-15T10:00:00.000Z'),
    ...overrides,
  };
}

describe('escapeHtml', () => {
  it('escapes the characters Telegram parses as markup', () => {
    expect(escapeHtml('<b>x</b>')).toBe('&lt;b&gt;x&lt;/b&gt;');
  });

  it('escapes ampersands before anything else, so entities are not doubled', () => {
    expect(escapeHtml('Tom & <Jerry>')).toBe('Tom &amp; &lt;Jerry&gt;');
  });

  it('leaves ordinary text untouched', () => {
    expect(escapeHtml('Kino nomi 2: qaytish')).toBe('Kino nomi 2: qaytish');
  });
});

describe('formatMovieCaption', () => {
  it('includes title, rating, description and code', () => {
    const caption = formatMovieCaption(movie());

    expect(caption).toContain('Interstellar');
    expect(caption).toContain('8.6');
    expect(caption).toContain('wormhole');
    expect(caption).toContain('123456');
  });

  it('omits rating and description when they are null', () => {
    const caption = formatMovieCaption(movie({ rating: null, description: null }));

    expect(caption).toContain('Interstellar');
    expect(caption).not.toContain('⭐');
    expect(caption).toContain('123456');
  });

  it('escapes a title containing markup', () => {
    const caption = formatMovieCaption(movie({ title: '<script>alert(1)</script>' }));

    expect(caption).not.toContain('<script>');
    expect(caption).toContain('&lt;script&gt;');
  });

  it('stays within the Telegram caption limit for the longest allowed input', () => {
    const caption = formatMovieCaption(
      movie({ title: 'T'.repeat(200), description: 'D'.repeat(700), rating: 'R'.repeat(20) }),
    );

    expect(caption.length).toBeLessThanOrEqual(1024);
  });
});

describe('formatMovieDetail', () => {
  it('shows a dash for missing optional fields rather than "null"', () => {
    const detail = formatMovieDetail(movie({ rating: null, description: null }));

    expect(detail).not.toContain('null');
    expect(detail).toContain('—');
  });

  it('shows the upload date', () => {
    expect(formatMovieDetail(movie())).toContain('2026-01-15');
  });
});

describe('formatMovieList', () => {
  function page(overrides: Partial<MoviePage> = {}): MoviePage {
    return { movies: [movie()], total: 1, page: 1, pageSize: 10, totalPages: 1, ...overrides };
  }

  it('lists code and title per row', () => {
    const text = formatMovieList(page());

    expect(text).toContain('123456');
    expect(text).toContain('Interstellar');
  });

  it('says so when there is nothing stored', () => {
    expect(formatMovieList(page({ movies: [], total: 0 }))).toContain('yo‘q');
  });

  it('shows the page position', () => {
    expect(formatMovieList(page({ page: 2, totalPages: 7, total: 65 }))).toContain('2/7');
  });

  it('escapes titles in the list too', () => {
    const text = formatMovieList(page({ movies: [movie({ title: '<i>x</i>' })] }));

    expect(text).not.toContain('<i>');
  });
});

/**
 * Escaping expands text — one `&` becomes five characters — so a field that
 * passed validation as plain text can exceed Telegram's limit once escaped.
 * The API answers 400, which reaches the user as a generic failure instead of
 * their movie. These are the cases that actually overflowed before budgeting.
 */
describe('Telegram length limits', () => {
  const CAPTION_LIMIT = 1024;
  const MESSAGE_LIMIT = 4096;

  it('keeps a caption of all ampersands within the caption limit', () => {
    const caption = formatMovieCaption(
      movie({ title: '&'.repeat(200), rating: '8.6', description: '&'.repeat(700) }),
    );

    expect(caption.length).toBeLessThanOrEqual(CAPTION_LIMIT);
  });

  it('keeps a caption of angle brackets within the caption limit', () => {
    const caption = formatMovieCaption(
      movie({ title: '<'.repeat(200), rating: '>'.repeat(20), description: '<'.repeat(700) }),
    );

    expect(caption.length).toBeLessThanOrEqual(CAPTION_LIMIT);
  });

  it('never truncates through an HTML entity', () => {
    const caption = formatMovieCaption(movie({ description: '&'.repeat(700) }));

    // A cut inside &amp; would leave a bare & and be rejected as broken markup.
    expect(caption).not.toMatch(/&(?!amp;|lt;|gt;)/);
  });

  it('keeps the code even when everything else is trimmed away', () => {
    const caption = formatMovieCaption(
      movie({ code: '424242', title: '&'.repeat(200), description: '&'.repeat(700) }),
    );

    expect(caption).toContain('424242');
  });

  it('keeps the detail message within the message limit', () => {
    const detail = formatMovieDetail(
      movie({ title: '&'.repeat(200), rating: '&'.repeat(20), description: '&'.repeat(700) }),
    );

    expect(detail.length).toBeLessThanOrEqual(MESSAGE_LIMIT);
  });

  it('keeps a full page of long titles within the message limit', () => {
    const movies = Array.from({ length: 10 }, () => movie({ title: '&'.repeat(200) }));

    const text = formatMovieList({ movies, total: 10, page: 1, pageSize: 10, totalPages: 1 });

    expect(text.length).toBeLessThanOrEqual(MESSAGE_LIMIT);
  });

  it('shares the row budget so late rows are not dropped', () => {
    const movies = Array.from({ length: 50 }, (_, i) =>
      movie({ code: String(100000 + i), title: '&'.repeat(200) }),
    );

    const text = formatMovieList({ movies, total: 50, page: 1, pageSize: 50, totalPages: 1 });

    expect(text.length).toBeLessThanOrEqual(MESSAGE_LIMIT);
    expect(text).toContain('100049');
  });

  it('leaves ordinary content untouched', () => {
    const caption = formatMovieCaption(
      movie({ title: 'Tom & Jerry', rating: '8.6', description: 'Mushuk va sichqon.' }),
    );

    expect(caption).toContain('Tom &amp; Jerry');
    expect(caption).toContain('Mushuk va sichqon.');
    expect(caption).not.toContain('…');
  });
});
