import { Composer, InlineKeyboard, type CommandContext } from 'grammy';
import type { AdminService } from '../../../services/admin.service.js';
import type { MovieService } from '../../../services/movie.service.js';
import type { MoviePage } from '../../../types/movie.types.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCommandError } from '../../../utils/errors.util.js';
import { formatMovieList } from '../../../utils/format.util.js';
import { requireAdmin } from '../../middlewares/auth.middleware.js';

const USAGE = 'Ishlatilishi: /list yoki /list 2';

/** Callback payload prefix. Kept short — Telegram caps callback data at 64 bytes. */
const PAGE_PREFIX = 'list:';

/** Pressing the page counter does nothing but acknowledge itself. */
const NOOP = 'list:noop';

/**
 * Prev/next buttons for one page.
 *
 * A button that cannot move anywhere is left out rather than shown greyed:
 * Telegram has no disabled state, so the only way to say "this is the first
 * page" is not to offer a way back from it.
 *
 * Returns undefined when there is nothing to page through, so a single-page
 * list is not decorated with controls that do nothing.
 */
export function buildPageKeyboard(page: MoviePage): InlineKeyboard | undefined {
  if (page.totalPages <= 1) {
    return undefined;
  }

  const keyboard = new InlineKeyboard();

  if (page.page > 1) {
    keyboard.text('◀ Oldingi', `${PAGE_PREFIX}${String(page.page - 1)}`);
  }

  keyboard.text(`${String(page.page)}/${String(page.totalPages)}`, NOOP);

  if (page.page < page.totalPages) {
    keyboard.text('Keyingi ▶', `${PAGE_PREFIX}${String(page.page + 1)}`);
  }

  return keyboard;
}

/**
 * Message options for one page.
 *
 * `reply_markup` is omitted rather than set to undefined: with
 * `exactOptionalPropertyTypes` the two are not the same thing, and Telegram
 * reads an explicit undefined differently from an absent field.
 */
function pageOptions(page: MoviePage): {
  parse_mode: 'HTML';
  reply_markup?: InlineKeyboard;
} {
  const keyboard = buildPageKeyboard(page);
  return {
    parse_mode: 'HTML',
    ...(keyboard === undefined ? {} : { reply_markup: keyboard }),
  };
}

/**
 * Lists stored movies, newest first (CLAUDE.md §1).
 *
 * The command and the buttons share one renderer, so a page reached by typing
 * `/list 3` and one reached by tapping through look the same.
 *
 * Pagination arithmetic belongs to the service — including clamping a page past
 * the end — so this only decides which page was asked for.
 */
export function createListCommandHandler(movieService: MovieService) {
  return async (ctx: CommandContext<BotContext>): Promise<void> => {
    const raw = ctx.match.trim();
    const page = raw === '' ? 1 : Number(raw);

    if (!Number.isInteger(page) || page < 1) {
      throw new InvalidCommandError('Sahifa raqami musbat butun son bo‘lishi kerak.', USAGE);
    }

    const result = await movieService.listMovies({ page });

    await ctx.reply(formatMovieList(result), pageOptions(result));
  };
}

export function createListMoviesHandlers(
  movieService: MovieService,
  adminService: AdminService,
): Composer<BotContext> {
  const composer = new Composer<BotContext>();
  const admin = requireAdmin(adminService);

  composer.command('list', admin, createListCommandHandler(movieService));

  // Guarded exactly like the command: an admin removed since the message was
  // sent must not keep paging through it.
  composer.callbackQuery(new RegExp(`^${PAGE_PREFIX}\\d+$`), admin, async (ctx) => {
    const page = Number(ctx.callbackQuery.data.slice(PAGE_PREFIX.length));
    const result = await movieService.listMovies({ page });

    await ctx.answerCallbackQuery();
    // Edited in place so paging does not bury the chat under copies of the list.
    await ctx.editMessageText(formatMovieList(result), pageOptions(result));
  });

  composer.callbackQuery(NOOP, admin, async (ctx) => {
    // The counter is a label, not a control. Answering clears the spinner that
    // Telegram shows until a callback is acknowledged.
    await ctx.answerCallbackQuery();
  });

  return composer;
}
