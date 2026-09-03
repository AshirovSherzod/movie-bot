import type { Conversation } from '@grammyjs/conversations';
import type { MovieService } from '../../services/movie.service.js';
import type { BotContext } from '../../types/context.types.js';
import {
  firstError,
  movieDescriptionSchema,
  movieRatingSchema,
  movieTitleSchema,
} from '../../utils/validation.util.js';

/** Registered name — the handler enters the conversation by this string. */
export const UPLOAD_MOVIE_CONVERSATION = 'upload-movie';

const SKIP = '/skip';
const CANCEL = '/cancel';

type UploadConversation = Conversation<BotContext, BotContext>;

/**
 * Multi-step upload flow (CLAUDE.md §2): video, then title, rating, description.
 *
 * A conversation replays its own code from the start on every new update, so
 * anything with a side effect must go through `conversation.external()`.
 * Calling the service directly would re-run the insert on each step and store
 * the same movie several times under different codes.
 *
 * The service is injected rather than imported so this stays testable and so the
 * conversation never reaches for a repository itself (§3).
 */
export function createUploadMovieConversation(movieService: MovieService) {
  return async function uploadMovie(
    conversation: UploadConversation,
    ctx: BotContext,
  ): Promise<void> {
    const fileId = await collectVideo(conversation, ctx);
    if (fileId === null) {
      return;
    }

    const title = await ask(conversation, ctx, {
      prompt: '📝 Kino nomini yuboring:',
      validate: (value) => firstError(movieTitleSchema.safeParse(value)),
      optional: false,
    });
    // `optional: false` means /skip is refused, so null cannot come back here —
    // only a cancel can, as undefined.
    if (title === undefined || title === null) return;

    const rating = await ask(conversation, ctx, {
      prompt: `⭐ Reytingni yuboring (masalan 8.6).\n${SKIP} — o‘tkazib yuborish`,
      validate: (value) => firstError(movieRatingSchema.safeParse(value)),
      optional: true,
    });
    if (rating === undefined) return;

    const description = await ask(conversation, ctx, {
      prompt: `📄 Qisqacha tavsif yuboring.\n${SKIP} — o‘tkazib yuborish`,
      validate: (value) => firstError(movieDescriptionSchema.safeParse(value)),
      optional: true,
    });
    if (description === undefined) return;

    // The only side effect in the flow, and the reason external() exists.
    const movie = await conversation.external(() =>
      movieService.createMovie({
        title,
        rating: rating,
        description: description,
        fileId,
      }),
    );

    await ctx.reply(
      [
        '✅ Kino saqlandi!',
        '',
        `🔑 Kod: <code>${movie.code}</code>`,
        '',
        'Foydalanuvchilar shu kodni yuborib kinoni oladi.',
      ].join('\n'),
      { parse_mode: 'HTML' },
    );
  };
}

/**
 * Takes the video from the update that started the flow, or waits for one.
 *
 * @returns the Telegram file id, or `null` if the admin cancelled.
 */
async function collectVideo(
  conversation: UploadConversation,
  ctx: BotContext,
): Promise<string | null> {
  const entered = ctx.message?.video?.file_id;
  if (entered !== undefined) {
    return entered;
  }

  await ctx.reply(`🎬 Kino videosini yuboring.\n${CANCEL} — bekor qilish`);

  for (;;) {
    const update = await conversation.wait();

    if (update.message?.text?.trim() === CANCEL) {
      await update.reply('Bekor qilindi.');
      return null;
    }

    const fileId = update.message?.video?.file_id;
    if (fileId !== undefined) {
      return fileId;
    }

    // A video sent as a file arrives as a document, which carries no duration
    // and cannot be replayed inline — worth saying rather than silently ignoring.
    await update.reply('Bu video emas. Videoni fayl sifatida emas, oddiy video sifatida yuboring.');
  }
}

interface AskOptions {
  readonly prompt: string;
  readonly validate: (value: string) => string | null;
  /** Optional answers accept /skip and resolve to null. */
  readonly optional: boolean;
}

/**
 * Asks one question and keeps asking until the answer validates.
 *
 * Returns `undefined` when the admin cancelled, so a caller can tell "cancelled"
 * apart from "skipped" (`null`) — the two must not collapse, or a cancel would
 * silently store a movie with an empty field.
 */
async function ask(
  conversation: UploadConversation,
  ctx: BotContext,
  options: AskOptions,
): Promise<string | null | undefined> {
  await ctx.reply(`${options.prompt}\n${CANCEL} — bekor qilish`);

  for (;;) {
    const update = await conversation.waitFor('message:text');
    const answer = update.message.text.trim();

    if (answer === CANCEL) {
      await update.reply('Bekor qilindi.');
      return undefined;
    }

    if (answer === SKIP) {
      if (options.optional) {
        return null;
      }
      await update.reply('Bu maydonni o‘tkazib yuborib bo‘lmaydi.');
      continue;
    }

    const problem = options.validate(answer);
    if (problem === null) {
      return answer;
    }

    await update.reply(problem);
  }
}
