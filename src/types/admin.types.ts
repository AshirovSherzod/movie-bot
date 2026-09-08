/**
 * Domain types for admins — plain data, no Prisma and no grammY.
 *
 * Telegram ids are carried as `number` rather than `bigint`. They are stored as
 * bigint because they outgrew 32 bits, but they stay far below 2^53, so a
 * JavaScript number holds them exactly and spares every caller the friction of
 * mixing bigint into arithmetic and formatting.
 */
export interface Admin {
  readonly telegramId: number;
  /** Captured from Telegram when appointed; null when it would not reveal one. */
  readonly name: string | null;
  readonly addedBy: number;
  readonly addedAt: Date;
}

/** Everything needed to appoint someone. Timestamps are assigned by the database. */
export interface NewAdmin {
  readonly telegramId: number;
  readonly name: string | null;
  readonly addedBy: number;
}

/** What the bot may act as, in increasing order of authority. */
export type Role = 'user' | 'admin' | 'superadmin';
