import { beforeEach, describe, expect, it } from 'vitest';
import { createDeleteMovieHandler } from '../src/bot/handlers/admin/delete-movie.handler.js';
import { createListCommandHandler } from '../src/bot/handlers/admin/list-movies.handler.js';
import { createReadMovieHandler } from '../src/bot/handlers/admin/read-movie.handler.js';
import { createUpdateMovieHandler } from '../src/bot/handlers/admin/update-movie.handler.js';
import { MovieService } from '../src/services/movie.service.js';
import type { BotContext } from '../src/types/context.types.js';
import { InvalidCommandError, MovieNotFoundError } from '../src/utils/errors.util.js';
import { captureError } from './helpers/capture-error.js';
import { InMemoryMovieRepository } from './helpers/in-memory-movie.repository.js';

type CommandCtx = Parameters<ReturnType<typeof createListCommandHandler>>[0];

/** Command context stub: only `match` and `reply` are used by these handlers. */
function commandContext(match: string): { ctx: CommandCtx; replies: string[] } {
  const replies: string[] = [];
  const ctx = {
    update: { update_id: 1 },
    from: { id: 111, is_bot: false, first_name: 'A' },
    match,
    reply: (text: string): Promise<void> => {
      replies.push(text);
      return Promise.resolve();
    },
  } as unknown as BotContext as CommandCtx;

  return { ctx, replies };
}

describe('admin CRUD handlers', () => {
  let repository: InMemoryMovieRepository;
  let service: MovieService;
  let code: string;

  beforeEach(async () => {
    repository = new InMemoryMovieRepository();
    service = new MovieService(repository);
    const movie = await service.createMovie({
      title: 'Interstellar',
      rating: '8.6',
      description: 'Kosmos haqida',
      fileId: 'FILE',
    });
    code = movie.code;
  });

  describe('/list', () => {
    it('lists movies with no argument', async () => {
      const { ctx, replies } = commandContext('');

      await createListCommandHandler(service)(ctx);

      expect(replies[0]).toContain('Interstellar');
      expect(replies[0]).toContain(code);
    });

    it('accepts a page number', async () => {
      const { ctx, replies } = commandContext('1');

      await createListCommandHandler(service)(ctx);

      expect(replies[0]).toContain('1/1');
    });

    it('returns an empty page past the end rather than failing', async () => {
      const { ctx, replies } = commandContext('99');

      await createListCommandHandler(service)(ctx);

      expect(replies[0]).toContain('yo‘q');
    });

    it.each(['0', '-1', 'abc', '1.5'])('rejects page %s', async (page) => {
      const { ctx } = commandContext(page);

      const error = await captureError(() => createListCommandHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
    });

    it('shows the usage line when rejecting', async () => {
      const { ctx } = commandContext('abc');

      const error = await captureError(() => createListCommandHandler(service)(ctx));

      expect((error as InvalidCommandError).userMessage).toContain('/list');
    });
  });

  describe('/get', () => {
    it('shows the full detail', async () => {
      const { ctx, replies } = commandContext(code);

      await createReadMovieHandler(service)(ctx);

      expect(replies[0]).toContain('Interstellar');
      expect(replies[0]).toContain('8.6');
      expect(replies[0]).toContain('Kosmos haqida');
    });

    it('raises MovieNotFoundError for an unknown code', async () => {
      const { ctx } = commandContext(code === '000000' ? '000001' : '000000');

      const error = await captureError(() => createReadMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(MovieNotFoundError);
    });

    it('rejects a malformed code before touching the service', async () => {
      const { ctx } = commandContext('12ab');

      const error = await captureError(() => createReadMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
    });
  });

  describe('/edit', () => {
    it.each([
      ['nomi', 'Dune', 'title', 'Dune'],
      ['title', 'Dune', 'title', 'Dune'],
      ['reyting', '9.1', 'rating', '9.1'],
      ['tavsif', 'Yangi tavsif', 'description', 'Yangi tavsif'],
    ])('updates %s', async (alias, value, field, expected) => {
      const { ctx } = commandContext(`${code} ${alias} ${value}`);

      await createUpdateMovieHandler(service)(ctx);

      expect(await repository.findByCode(code)).toMatchObject({ [field]: expected });
    });

    it('keeps multi-word values intact', async () => {
      const { ctx } = commandContext(`${code} nomi The Dark Knight`);

      await createUpdateMovieHandler(service)(ctx);

      expect((await repository.findByCode(code))?.title).toBe('The Dark Knight');
    });

    it('leaves the other fields untouched', async () => {
      const { ctx } = commandContext(`${code} reyting 9.9`);

      await createUpdateMovieHandler(service)(ctx);

      expect(await repository.findByCode(code)).toMatchObject({
        title: 'Interstellar',
        description: 'Kosmos haqida',
      });
    });

    it('clears an optional field with a dash', async () => {
      const { ctx } = commandContext(`${code} reyting -`);

      await createUpdateMovieHandler(service)(ctx);

      expect((await repository.findByCode(code))?.rating).toBeNull();
    });

    it('refuses to clear the title', async () => {
      const { ctx } = commandContext(`${code} nomi -`);

      const error = await captureError(() => createUpdateMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
      expect((await repository.findByCode(code))?.title).toBe('Interstellar');
    });

    it('never lets the code itself be edited', async () => {
      const { ctx } = commandContext(`${code} kod 999999`);

      const error = await captureError(() => createUpdateMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
      expect(await repository.findByCode(code)).not.toBeNull();
    });

    it.each([
      ['no arguments', ''],
      ['code only', 'CODE'],
      ['no value', 'CODE nomi'],
      ['unknown field', 'CODE narsa qiymat'],
      ['bad code', '12ab nomi Dune'],
    ])('rejects %s', async (_label, template) => {
      const { ctx } = commandContext(template.replace('CODE', code));

      const error = await captureError(() => createUpdateMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
    });

    it('raises MovieNotFoundError for an unknown code', async () => {
      const unknown = code === '000000' ? '000001' : '000000';
      const { ctx } = commandContext(`${unknown} nomi Dune`);

      const error = await captureError(() => createUpdateMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(MovieNotFoundError);
    });
  });

  describe('/delete', () => {
    it('removes the movie and names what went', async () => {
      const { ctx, replies } = commandContext(code);

      await createDeleteMovieHandler(service)(ctx);

      expect(replies[0]).toContain('Interstellar');
      expect(await repository.findByCode(code)).toBeNull();
    });

    it('raises MovieNotFoundError for an unknown code', async () => {
      const { ctx } = commandContext(code === '000000' ? '000001' : '000000');

      const error = await captureError(() => createDeleteMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(MovieNotFoundError);
    });

    it('reports a second delete rather than succeeding quietly', async () => {
      const first = commandContext(code);
      const second = commandContext(code);

      await createDeleteMovieHandler(service)(first.ctx);
      const error = await captureError(() => createDeleteMovieHandler(service)(second.ctx));

      expect(error).toBeInstanceOf(MovieNotFoundError);
    });

    it('rejects a malformed code without deleting anything', async () => {
      const { ctx } = commandContext('12ab');

      const error = await captureError(() => createDeleteMovieHandler(service)(ctx));

      expect(error).toBeInstanceOf(InvalidCommandError);
      expect(await repository.count()).toBe(1);
    });
  });
});
