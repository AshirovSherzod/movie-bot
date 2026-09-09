import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLookupMovieHandler } from '../src/bot/handlers/user/lookup-movie.handler.js';
import { AdminService } from '../src/services/admin.service.js';
import { MovieService } from '../src/services/movie.service.js';
import type { BotContext } from '../src/types/context.types.js';
import { InvalidCodeError, MovieNotFoundError } from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { InMemoryAdminRepository } from './helpers/in-memory-admin.repository.js';
import { InMemoryMovieRepository } from './helpers/in-memory-movie.repository.js';

const SUPERADMIN = 111;
const APPOINTED = 222;
const VIEWER = 999;

interface SentVideo {
  fileId: string;
  caption: string;
  protectContent: boolean | undefined;
}

/** Context stub carrying just what the lookup handler touches. */
function lookupContext(
  text: string,
  telegramId = VIEWER,
): { ctx: BotContext; videos: SentVideo[] } {
  const videos: SentVideo[] = [];
  const ctx = {
    update: { update_id: 1 },
    from: { id: telegramId, is_bot: false, first_name: 'T' },
    message: { text },
    replyWithVideo: (
      fileId: string,
      other?: { caption?: string; protect_content?: boolean },
    ): Promise<void> => {
      videos.push({
        fileId,
        caption: other?.caption ?? '',
        protectContent: other?.protect_content,
      });
      return Promise.resolve();
    },
  } as unknown as BotContext;

  return { ctx, videos };
}

const noop = (): Promise<void> => Promise.resolve();

describe('lookup handler', () => {
  let movieService: MovieService;
  let adminService: AdminService;
  let storedCode: string;

  beforeEach(async () => {
    movieService = new MovieService(new InMemoryMovieRepository());
    adminService = new AdminService(new InMemoryAdminRepository(), SUPERADMIN);
    await adminService.addAdmin({ telegramId: APPOINTED, name: 'Aziz', by: SUPERADMIN });

    const movie = await movieService.createMovie({
      title: 'Interstellar',
      rating: '8.6',
      description: 'A team travels through a wormhole.',
      fileId: 'FILE_ID_123',
    });
    storedCode = movie.code;
  });

  const handler = (): ReturnType<typeof createLookupMovieHandler> =>
    createLookupMovieHandler(movieService, adminService);

  describe('sending the movie', () => {
    it('sends the video for a known code', async () => {
      const { ctx, videos } = lookupContext(storedCode);

      await handler()(ctx, noop);

      expect(videos).toHaveLength(1);
      expect(videos[0]?.fileId).toBe('FILE_ID_123');
    });

    it('sends a reference, never the file itself', async () => {
      const { ctx, videos } = lookupContext(storedCode);

      await handler()(ctx, noop);

      // The handler passes Telegram's own file id straight back; if this ever
      // became a URL or a buffer the bot would start paying for the bandwidth.
      expect(videos[0]?.fileId).toBe('FILE_ID_123');
    });

    it('includes the title and rating in the caption', async () => {
      const { ctx, videos } = lookupContext(storedCode);

      await handler()(ctx, noop);

      expect(videos[0]?.caption).toContain('Interstellar');
      expect(videos[0]?.caption).toContain('8.6');
    });

    it('accepts a code with surrounding whitespace', async () => {
      const { ctx, videos } = lookupContext(`  ${storedCode}  `);

      await handler()(ctx, noop);

      expect(videos).toHaveLength(1);
    });
  });

  describe('forward and save protection', () => {
    it('locks the message for an ordinary viewer', async () => {
      const { ctx, videos } = lookupContext(storedCode, VIEWER);

      await handler()(ctx, noop);

      expect(videos[0]?.protectContent).toBe(true);
    });

    it('leaves it unlocked for an appointed admin', async () => {
      const { ctx, videos } = lookupContext(storedCode, APPOINTED);

      await handler()(ctx, noop);

      expect(videos[0]?.protectContent).toBe(false);
    });

    it('leaves it unlocked for the superadmin', async () => {
      const { ctx, videos } = lookupContext(storedCode, SUPERADMIN);

      await handler()(ctx, noop);

      expect(videos[0]?.protectContent).toBe(false);
    });

    it('locks it again once an admin is removed', async () => {
      await adminService.removeAdmin({ telegramId: APPOINTED, by: SUPERADMIN });
      const { ctx, videos } = lookupContext(storedCode, APPOINTED);

      await handler()(ctx, noop);

      expect(videos[0]?.protectContent).toBe(true);
    });

    it('locks it for an update carrying no sender', async () => {
      // Nothing identifies the recipient, so the safer branch has to win.
      const { ctx, videos } = lookupContext(storedCode);
      Object.defineProperty(ctx, 'from', { value: undefined });

      await handler()(ctx, noop);

      expect(videos[0]?.protectContent).toBe(true);
    });
  });

  describe('rejections', () => {
    it('raises MovieNotFoundError for a well-formed but unknown code', async () => {
      const unknown = storedCode === '9' ? '8' : '9';
      const { ctx, videos } = lookupContext(unknown);

      const error = await captureError(() => handler()(ctx, noop));

      expect(error).toBeInstanceOf(MovieNotFoundError);
      expect(videos).toEqual([]);
    });

    it.each([
      ['beyond the maximum length', '1234567890'],
      ['spaces inside', '12 34'],
      ['letters', 'salom'],
      ['empty', ''],
      ['mixed', '12ab56'],
    ])('raises InvalidCodeError for %s', async (_label, text) => {
      const { ctx, videos } = lookupContext(text);

      const error = await captureError(() => handler()(ctx, noop));

      expect(error).toBeInstanceOf(InvalidCodeError);
      expect(videos).toEqual([]);
    });

    it('never echoes the raw input back to the user', async () => {
      const { ctx } = lookupContext('<b>*_hack_*</b>');

      const error = await captureError(() => handler()(ctx, noop));

      expect(error).toBeInstanceOf(InvalidCodeError);
      expect((error as InvalidCodeError).userMessage).not.toContain('hack');
      expect((error as InvalidCodeError).userMessage).not.toContain('<');
    });

    it('replies for a code that was deleted', async () => {
      await movieService.deleteMovie(storedCode);
      const { ctx } = lookupContext(storedCode);

      const error = await captureError(() => handler()(ctx, noop));

      expect(error).toBeInstanceOf(MovieNotFoundError);
    });

    it('does not call the service at all for malformed input', async () => {
      const spy = vi.spyOn(movieService, 'getMovieByCode');
      const { ctx } = lookupContext('nope');

      await captureError(() => handler()(ctx, noop));

      // Validation happens at the boundary (§8), so a bad code never reaches a
      // query — which is what keeps brute-force cheap for us and costly for them.
      expect(spy).not.toHaveBeenCalled();
    });
  });
});
