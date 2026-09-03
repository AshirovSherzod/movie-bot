import type { Movie, MoviePage } from '../types/movie.types.js';

/**
 * Reply formatting.
 *
 * Replies use Telegram's HTML parse mode, so every value that came from a
 * person is escaped before it is interpolated. Titles and descriptions are
 * written by an admin rather than by the public, but an unescaped `<` would
 * still break the message — or silently swallow the rest of it.
 *
 * Escaping also grows the text: a single `&` becomes five characters. A field
 * that passed validation as plain text can therefore blow past Telegram's
 * limits once escaped, and the API answers 400 — which the user sees as a
 * generic failure instead of their movie. Every field is budgeted below so the
 * assembled message cannot exceed the limit, whatever it contains.
 */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Telegram's hard caps. */
const CAPTION_LIMIT = 1024;
const MESSAGE_LIMIT = 4096;

/**
 * Escapes `text` so the result fits `budget`, trimming plain characters until
 * it does.
 *
 * The plain text is shortened before escaping, never the escaped output — a cut
 * through `&amp;` would emit broken markup and be rejected just the same.
 */
function escapeWithin(text: string, budget: number): string {
  if (budget <= 0) {
    return '';
  }

  const escaped = escapeHtml(text);
  if (escaped.length <= budget) {
    return escaped;
  }

  const ellipsis = '…';
  let plain = text;
  while (plain.length > 0) {
    plain = plain.slice(0, -1);
    const candidate = escapeHtml(plain);
    if (candidate.length + ellipsis.length <= budget) {
      return candidate + ellipsis;
    }
  }

  return '';
}

/**
 * Caption sent with the video when a user redeems a code.
 *
 * The code line is reserved first: it is the one part the reader may need to
 * share again, so it must survive even when the description does not.
 */
export function formatMovieCaption(movie: Movie): string {
  const codeLine = `🔑 <code>${escapeHtml(movie.code)}</code>`;
  // Emoji, tags and the blank lines that separate the blocks.
  const decoration = 40;
  let remaining = CAPTION_LIMIT - codeLine.length - decoration;

  const title = escapeWithin(movie.title, Math.min(remaining, 300));
  remaining -= title.length;

  const rating = movie.rating === null ? null : escapeWithin(movie.rating, Math.min(remaining, 80));
  remaining -= rating?.length ?? 0;

  const lines = [`🎬 <b>${title}</b>`];
  if (rating !== null && rating !== '') {
    lines.push(`⭐ ${rating}`);
  }
  if (movie.description !== null) {
    const description = escapeWithin(movie.description, remaining);
    if (description !== '') {
      lines.push('', description);
    }
  }

  lines.push('', codeLine);
  return lines.join('\n');
}

/** Full detail for the admin `/get` command. */
export function formatMovieDetail(movie: Movie): string {
  const decoration = 120;
  let remaining = MESSAGE_LIMIT - decoration;

  const title = escapeWithin(movie.title, Math.min(remaining, 600));
  remaining -= title.length;

  const rating =
    movie.rating === null ? '—' : escapeWithin(movie.rating, Math.min(remaining, 200)) || '—';
  remaining -= rating.length;

  const description = movie.description === null ? '—' : escapeWithin(movie.description, remaining);

  return [
    `🎬 <b>${title}</b>`,
    `🔑 Kod: <code>${escapeHtml(movie.code)}</code>`,
    `⭐ Reyting: ${rating}`,
    `📝 Tavsif: ${description === '' ? '—' : description}`,
    `📅 Yuklangan: ${movie.createdAt.toISOString().slice(0, 10)}`,
  ].join('\n');
}

/**
 * One page of the admin list.
 *
 * The per-row budget is shared evenly rather than first-come: a single long
 * title must not push the last rows off the message entirely.
 */
export function formatMovieList(page: MoviePage): string {
  if (page.movies.length === 0) {
    return 'Hozircha bironta kino yo‘q.';
  }

  const header = `📚 Kinolar (${String(page.total)} ta) — sahifa ${String(page.page)}/${String(page.totalPages)}`;
  // Each row also carries a code in <code> tags and a separator.
  const perRowDecoration = 30;
  const budget = Math.floor(
    (MESSAGE_LIMIT - header.length - 2) / page.movies.length - perRowDecoration,
  );

  const rows = page.movies.map(
    (movie) => `<code>${escapeHtml(movie.code)}</code> — ${escapeWithin(movie.title, budget)}`,
  );

  return [header, '', ...rows].join('\n');
}
