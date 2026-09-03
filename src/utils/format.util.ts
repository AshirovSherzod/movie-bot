import type { Movie, MoviePage } from '../types/movie.types.js';

/**
 * Reply formatting.
 *
 * Replies use Telegram's HTML parse mode, so every value that came from a
 * person is escaped before it is interpolated. Titles and descriptions are
 * written by an admin rather than by the public, but an unescaped `<` would
 * still break the message — or silently swallow the rest of it.
 */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Caption sent with the video when a user redeems a code. */
export function formatMovieCaption(movie: Movie): string {
  const lines = [`🎬 <b>${escapeHtml(movie.title)}</b>`];

  if (movie.rating !== null) {
    lines.push(`⭐ ${escapeHtml(movie.rating)}`);
  }
  if (movie.description !== null) {
    lines.push('', escapeHtml(movie.description));
  }

  lines.push('', `🔑 <code>${escapeHtml(movie.code)}</code>`);
  return lines.join('\n');
}

/** Full detail for the admin `/get` command. */
export function formatMovieDetail(movie: Movie): string {
  return [
    `🎬 <b>${escapeHtml(movie.title)}</b>`,
    `🔑 Kod: <code>${escapeHtml(movie.code)}</code>`,
    `⭐ Reyting: ${movie.rating === null ? '—' : escapeHtml(movie.rating)}`,
    `📝 Tavsif: ${movie.description === null ? '—' : escapeHtml(movie.description)}`,
    `📅 Yuklangan: ${movie.createdAt.toISOString().slice(0, 10)}`,
  ].join('\n');
}

/** One page of the admin list. */
export function formatMovieList(page: MoviePage): string {
  if (page.movies.length === 0) {
    return 'Hozircha bironta kino yo‘q.';
  }

  const rows = page.movies.map(
    (movie) => `<code>${escapeHtml(movie.code)}</code> — ${escapeHtml(movie.title)}`,
  );

  return [
    `📚 Kinolar (${String(page.total)} ta) — sahifa ${String(page.page)}/${String(page.totalPages)}`,
    '',
    ...rows,
  ].join('\n');
}
