import type { MiddlewareFn } from 'grammy';
import type { AdminService } from '../../../services/admin.service.js';
import type { MovieService } from '../../../services/movie.service.js';
import type { BotContext } from '../../../types/context.types.js';
import { InvalidCodeError } from '../../../utils/errors.util.js';
import { formatMovieCaption } from '../../../utils/format.util.js';
import { movieCodeSchema } from '../../../utils/validation.util.js';

/**
 * Turns a code into the movie video.
 *
 * The handler validates, calls one service method and formats one reply
 * (CLAUDE.md §8). It never decides what "not found" means — the service throws
 * MovieNotFoundError and the error middleware answers.
 *
 * Both services are injected, so this can be tested without a database.
 */
export function createLookupMovieHandler(
  movieService: MovieService,
  adminService: AdminService,
): MiddlewareFn<BotContext> {
  return async (ctx) => {
    const parsed = movieCodeSchema.safeParse(ctx.message?.text ?? '');
    if (!parsed.success) {
      // Thrown rather than replied, so every user-facing message stays in the
      // error middleware — and so the raw input is never echoed back.
      throw new InvalidCodeError(
        `Rejected lookup input of length ${String(ctx.message?.text?.length ?? 0)}`,
      );
    }

    const movie = await movieService.getMovieByCode(parsed.data);

    /**
     * Ordinary viewers get the message locked: Telegram then hides forwarding
     * and saving in its own clients. Admins do not, because they may need to
     * pass a film on elsewhere.
     *
     * This is a deterrent, not DRM. The bytes still reach the device, so a
     * client that ignores the flag — or a screen recorder — is not stopped by
     * it. It raises the effort for the ordinary case, which is the point.
     *
     * The check costs one indexed query per lookup, on the busiest route. That
     * is the price of exempting admins; protecting everyone would need no query
     * at all.
     */
    const protectContent = !(await adminService.isAdmin(ctx.from?.id));

    // The file id points at a video already stored on Telegram's servers, so
    // this sends a reference — the bot never downloads or re-uploads the file.
    await ctx.replyWithVideo(movie.fileId, {
      caption: formatMovieCaption(movie),
      parse_mode: 'HTML',
      protect_content: protectContent,
    });
  };
}
