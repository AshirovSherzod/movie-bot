import type { Context } from 'grammy';

/**
 * The context every middleware and handler receives.
 *
 * A plain grammY context: uploads are a single video-with-caption message, so
 * there is no multi-step flow and nothing to flavor it with. Declared here
 * anyway, as the one seam where a future plugin would be added — and as the
 * only place outside `src/bot/` that names grammY at all, since services and
 * repositories stay free of Telegram types (CLAUDE.md §3).
 */
export type BotContext = Context;
