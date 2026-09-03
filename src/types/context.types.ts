import type { ConversationFlavor } from '@grammyjs/conversations';
import type { Context } from 'grammy';

/**
 * The context every middleware and handler receives.
 *
 * Declared once here so the conversations flavor is applied consistently —
 * mixing flavored and unflavored contexts is a common source of type errors
 * that only surface deep inside a handler.
 *
 * This is the one place in the codebase outside `src/bot/` that names grammY:
 * services and repositories stay free of Telegram types (CLAUDE.md §3).
 */
export type BotContext = ConversationFlavor<Context>;
