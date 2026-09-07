import { beforeEach, describe, expect, it } from 'vitest';
import { createCreateMovieHandler } from '../src/bot/handlers/admin/create-movie.handler.js';
import { MovieService } from '../src/services/movie.service.js';
import type { BotContext } from '../src/types/context.types.js';
import { InvalidCaptionError } from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { InMemoryMovieRepository } from './helpers/in-memory-movie.repository.js';

/** Context stub carrying a video message with an optional caption. */
function uploadContext(options: { caption?: string; withVideo?: boolean } = {}): {
  ctx: BotContext;
  replies: string[];
} {
  const replies: string[] = [];
  const video = options.withVideo === false ? undefined : { file_id: 'FILE_ID_ABC' };

  const ctx = {
    update: { update_id: 1 },
    from: { id: 111, is_bot: false, first_name: 'A' },
    message: { video, caption: options.caption },
    reply: (text: string): Promise<void> => {
      replies.push(text);
      return Promise.resolve();
    },
  } as unknown as BotContext;

  return { ctx, replies };
}

const noop = (): Promise<void> => Promise.resolve();

describe('create movie handler', () => {
  let repository: InMemoryMovieRepository;
  let service: MovieService;

  beforeEach(() => {
    repository = new InMemoryMovieRepository();
    service = new MovieService(repository);
  });

  it('stores the movie and answers with status and code', async () => {
    const { ctx, replies } = uploadContext({ caption: 'Interstellar\n8.6\nTavsif' });

    await createCreateMovieHandler(service)(ctx, noop);

    expect(replies).toHaveLength(1);
    expect(replies[0]).toContain('Yuklandi');
    expect(replies[0]).toMatch(/[1-9]\d*/);
    expect(await service.listMovies()).toMatchObject({ total: 1 });
  });

  it('keeps the video file id from the message', async () => {
    const { ctx } = uploadContext({ caption: 'Interstellar' });

    await createCreateMovieHandler(service)(ctx, noop);

    const page = await service.listMovies();
    expect(page.movies[0]?.fileId).toBe('FILE_ID_ABC');
  });

  it('parses all three fields out of the caption', async () => {
    const { ctx } = uploadContext({ caption: 'Interstellar\n8.6\nKosmos haqida' });

    await createCreateMovieHandler(service)(ctx, noop);

    const page = await service.listMovies();
    expect(page.movies[0]).toMatchObject({
      title: 'Interstellar',
      rating: '8.6',
      description: 'Kosmos haqida',
    });
  });

  it('stores a title-only caption with nulls for the rest', async () => {
    const { ctx } = uploadContext({ caption: 'Interstellar' });

    await createCreateMovieHandler(service)(ctx, noop);

    const page = await service.listMovies();
    expect(page.movies[0]).toMatchObject({ rating: null, description: null });
  });

  it('reports a different code for each upload', async () => {
    const first = uploadContext({ caption: 'Birinchi' });
    const second = uploadContext({ caption: 'Ikkinchi' });

    await createCreateMovieHandler(service)(first.ctx, noop);
    await createCreateMovieHandler(service)(second.ctx, noop);

    expect(first.replies[0]).not.toBe(second.replies[0]);
    expect(await service.listMovies()).toMatchObject({ total: 2 });
  });

  it('rejects a video with no caption and stores nothing', async () => {
    const { ctx } = uploadContext({});

    const error = await captureError(() => createCreateMovieHandler(service)(ctx, noop));

    expect(error).toBeInstanceOf(InvalidCaptionError);
    expect(await repository.count()).toBe(0);
  });

  it('shows the expected format when the caption is unusable', async () => {
    const { ctx } = uploadContext({ caption: '   ' });

    const error = await captureError(() => createCreateMovieHandler(service)(ctx, noop));

    // The admin has already uploaded the file, so the reply has to say what to
    // fix, not merely that something was wrong.
    expect((error as InvalidCaptionError).userMessage).toContain('1-qator');
    expect((error as InvalidCaptionError).userMessage).toContain('Interstellar');
  });

  it('rejects a message carrying no video', async () => {
    const { ctx } = uploadContext({ caption: 'Interstellar', withVideo: false });

    const error = await captureError(() => createCreateMovieHandler(service)(ctx, noop));

    expect(error).toBeInstanceOf(InvalidCaptionError);
    expect(await repository.count()).toBe(0);
  });

  it('stores nothing when the caption is too long to accept', async () => {
    const { ctx } = uploadContext({ caption: 'T'.repeat(201) });

    await captureError(() => createCreateMovieHandler(service)(ctx, noop));

    expect(await repository.count()).toBe(0);
  });
});
