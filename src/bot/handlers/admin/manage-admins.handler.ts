import { Composer, InlineKeyboard } from 'grammy';
import type { AdminService } from '../../../services/admin.service.js';
import type { Admin } from '../../../types/admin.types.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCommandError, UnknownForwardOriginError } from '../../../utils/errors.util.js';
import { escapeHtml } from '../../../utils/format.util.js';
import { requireSuperadmin } from '../../middlewares/auth.middleware.js';

/** Callback payloads. Kept short — Telegram caps callback data at 64 bytes. */
const ADD = 'adm:add';
const CANCEL = 'adm:cancel';
const REMOVE_PREFIX = 'adm:rm:';

/**
 * How long the bot keeps waiting for the superadmin to name someone.
 *
 * Short on purpose: while waiting, an ordinary message from the superadmin is
 * read as an admin id rather than a movie code, and that surprise should not
 * outlive the intent behind it.
 */
const AWAIT_TIMEOUT_MS = 120_000;

const ASK_FOR_TARGET = [
  '➕ Kimni admin qilamiz?',
  '',
  "• O'sha odamning istalgan xabarini menga <b>forward</b> qiling",
  '• yoki uning <b>Telegram ID</b> raqamini yuboring',
  '',
  'ID ni @userinfobot dan olsa bo‘ladi.',
].join('\n');

/** Name shown for someone Telegram would not name. */
function displayName(admin: Admin): string {
  return admin.name ?? `ID ${String(admin.telegramId)}`;
}

function renderList(admins: readonly Admin[]): { text: string; keyboard: InlineKeyboard } {
  const keyboard = new InlineKeyboard();

  for (const admin of admins) {
    keyboard.text(`❌ ${displayName(admin)}`, `${REMOVE_PREFIX}${String(admin.telegramId)}`).row();
  }
  keyboard.text('➕ Admin qo‘shish', ADD);

  if (admins.length === 0) {
    return { text: '👥 Hozircha admin yo‘q.', keyboard };
  }

  const rows = admins.map(
    (admin) =>
      `• <b>${escapeHtml(displayName(admin))}</b> — <code>${String(admin.telegramId)}</code>`,
  );

  return {
    text: [`👥 Adminlar (${String(admins.length)} ta)`, '', ...rows].join('\n'),
    keyboard,
  };
}

/**
 * Superadmin-only admin management (CLAUDE.md §7).
 *
 * Appointing needs two messages — press the button, then name the person — so
 * the bot remembers, for a couple of minutes, that the superadmin is mid-flow.
 * That state is a single in-memory timestamp rather than a session store: there
 * is exactly one superadmin, the window is two minutes, and losing it on
 * restart costs one button press.
 *
 * The waiting state has to be checked before the code-lookup route, or the id
 * the superadmin sends would be read as a movie code instead.
 */
export function createManageAdminsHandlers(adminService: AdminService): Composer<BotContext> {
  const composer = new Composer<BotContext>();
  const superadminOnly = requireSuperadmin(adminService);

  /** When the superadmin's next message should be read as "appoint this person". */
  let awaitingUntil = 0;

  const isAwaiting = (ctx: BotContext): boolean =>
    adminService.isSuperadmin(ctx.from?.id) && Date.now() < awaitingUntil;

  async function showList(ctx: BotContext, edit: boolean): Promise<void> {
    const { text, keyboard } = renderList(await adminService.listAdmins());
    const options = { parse_mode: 'HTML', reply_markup: keyboard } as const;

    if (edit) {
      // The list is refreshed in place after a removal so the chat does not fill
      // with near-identical copies of it.
      await ctx.editMessageText(text, options);
      return;
    }
    await ctx.reply(text, options);
  }

  composer.command('admins', superadminOnly, async (ctx) => {
    awaitingUntil = 0;
    await showList(ctx, false);
  });

  composer.callbackQuery(ADD, superadminOnly, async (ctx) => {
    awaitingUntil = Date.now() + AWAIT_TIMEOUT_MS;
    // Answering the callback clears Telegram's loading spinner; without it the
    // button appears stuck even though the work is done.
    await ctx.answerCallbackQuery();
    await ctx.reply(ASK_FOR_TARGET, {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard().text('Bekor qilish', CANCEL),
    });
  });

  composer.callbackQuery(CANCEL, superadminOnly, async (ctx) => {
    awaitingUntil = 0;
    await ctx.answerCallbackQuery('Bekor qilindi');
    await ctx.editMessageText('Bekor qilindi.');
  });

  composer.callbackQuery(new RegExp(`^${REMOVE_PREFIX}\\d+$`), superadminOnly, async (ctx) => {
    const telegramId = Number(ctx.callbackQuery.data.slice(REMOVE_PREFIX.length));

    const removed = await adminService.removeAdmin({
      telegramId,
      by: ctx.from.id,
    });

    await ctx.answerCallbackQuery(`${displayName(removed)} olib tashlandi`);
    await showList(ctx, true);
  });

  /**
   * The second half of the appoint flow.
   *
   * Registered on every message so it can claim the one that follows the
   * button, and filtered down to exactly that case — otherwise the superadmin
   * could never look up a movie code again.
   */
  composer
    .on('message')
    .filter(isAwaiting)
    .use(async (ctx) => {
      awaitingUntil = 0;

      const target = resolveTarget(ctx);
      const admin = await adminService.addAdmin({
        telegramId: target.telegramId,
        name: target.name,
        // `.on('message')` guarantees a sender, and the filter above has
        // already established it is the superadmin.
        by: ctx.from.id,
      });

      await ctx.reply(`✅ <b>${escapeHtml(displayName(admin))}</b> admin qilindi.`, {
        parse_mode: 'HTML',
      });
      await showList(ctx, false);
    });

  return composer;
}

export interface AdminTarget {
  readonly telegramId: number;
  readonly name: string | null;
}

/**
 * Reads who to appoint from a forward or from a typed id.
 *
 * A forward carries the name for free. Telegram hides the original sender when
 * that person has asked it to, which is why typing the id stays available —
 * otherwise those people could never be appointed at all.
 */
export function resolveTarget(ctx: BotContext): AdminTarget {
  const forwarded = ctx.message?.forward_origin;

  if (forwarded !== undefined) {
    if (forwarded.type !== 'user') {
      throw new UnknownForwardOriginError();
    }
    const name = [forwarded.sender_user.first_name, forwarded.sender_user.last_name]
      .filter((part) => part !== undefined && part !== '')
      .join(' ');

    return {
      telegramId: forwarded.sender_user.id,
      name: name === '' ? null : name,
    };
  }

  const text = ctx.message?.text?.trim() ?? '';
  const telegramId = Number(text);

  if (!/^\d{1,15}$/.test(text) || !Number.isSafeInteger(telegramId) || telegramId <= 0) {
    throw new InvalidCommandError(
      'Bu Telegram ID ga o‘xshamaydi.',
      'Xabarni forward qiling yoki faqat raqamlardan iborat ID yuboring.',
    );
  }

  // Nothing to read a name from here; the list falls back to showing the id.
  return { telegramId, name: null };
}
