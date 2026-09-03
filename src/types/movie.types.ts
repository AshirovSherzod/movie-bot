/**
 * Domain types for movies — plain data, no Prisma and no grammY.
 *
 * The repository interface is written against these rather than against
 * Prisma's generated `Movie`, so services depend on the abstraction and not on
 * the storage engine (CLAUDE.md §4, Dependency Inversion).
 */

/** A stored movie, as the rest of the application sees it. */
export interface Movie {
  readonly id: string;
  /** Six-digit lookup code, unique across all movies. */
  readonly code: string;
  readonly title: string;
  readonly rating: string | null;
  readonly description: string | null;
  /** Telegram `file_id` of the uploaded video — not a URL, not a local path. */
  readonly fileId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Everything needed to store a new movie. `id` and timestamps are assigned by the database. */
export interface NewMovie {
  readonly code: string;
  readonly title: string;
  readonly rating: string | null;
  readonly description: string | null;
  readonly fileId: string;
}

/**
 * Fields an admin may edit. `code`, `id` and timestamps are deliberately absent:
 * a movie's code is the handle users already have, so it never changes.
 *
 * An absent key means "leave unchanged"; an explicit `null` clears the field.
 */
export interface MovieUpdate {
  readonly title?: string;
  readonly rating?: string | null;
  readonly description?: string | null;
  readonly fileId?: string;
}

/** Offset pagination for the admin list command. */
export interface MovieListOptions {
  readonly limit: number;
  readonly offset: number;
}
