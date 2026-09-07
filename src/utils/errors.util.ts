/**
 * Domain errors (CLAUDE.md §8).
 *
 * Every error carries the message the user should see, so the centralized error
 * middleware can reply without a growing `switch` over error types. Internal
 * detail stays in `message` (logged); `userMessage` is what reaches Telegram.
 */
export abstract class AppError extends Error {
  /** Safe to send to a Telegram user — never contains internal detail. */
  abstract readonly userMessage: string;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Error.captureStackTrace(this, new.target);
  }
}

/** A user sent a code that matches no movie. */
export class MovieNotFoundError extends AppError {
  readonly userMessage = 'Bunday kod bilan kino topilmadi. Kodni tekshirib, qaytadan yuboring.';

  constructor(readonly code: string) {
    super(`No movie found for code ${code}`);
  }
}

/**
 * Input was not a well-formed code.
 *
 * The raw input is deliberately kept out of `userMessage`: echoing arbitrary
 * user text back into a Telegram reply invites formatting-injection.
 */
export class InvalidCodeError extends AppError {
  readonly userMessage = 'Kod faqat raqamlardan iborat bo‘lishi kerak. Masalan: 42';

  constructor(message = 'Value is not a valid movie code') {
    super(message);
  }
}

/** A generated or supplied code is already taken — the `code` column is unique. */
export class DuplicateCodeError extends AppError {
  readonly userMessage = 'Bu kod allaqachon band. Boshqa kod tanlang.';

  constructor(readonly code: string) {
    super(`Movie code ${code} already exists`);
  }
}

/** Every generation attempt collided — effectively impossible unless the table is saturated. */
export class CodeGenerationFailedError extends AppError {
  readonly userMessage = 'Hozir kod yaratib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.';

  constructor(readonly attempts: number) {
    super(`Failed to generate a unique movie code after ${String(attempts)} attempts`);
  }
}

/** A non-admin tried to reach an admin-only command (§7). */
export class NotAuthorizedError extends AppError {
  readonly userMessage = 'Bu buyruq faqat administrator uchun.';

  constructor(readonly telegramId: number) {
    super(`Telegram user ${String(telegramId)} is not an admin`);
  }
}

/**
 * The user exceeded the allowed number of code lookups.
 *
 * With codes as short as a single digit this limit no longer prevents someone
 * walking the whole space — it only slows them down. Short codes were chosen
 * for how easily they are typed, which means the code is an identifier rather
 * than a secret.
 */
export class RateLimitedError extends AppError {
  readonly userMessage = 'Juda ko‘p urinish. Bir daqiqadan so‘ng qayta urinib ko‘ring.';

  constructor(
    readonly telegramId: number,
    readonly retryAfterMs: number,
  ) {
    super(`Telegram user ${String(telegramId)} rate limited for ${String(retryAfterMs)}ms`);
  }
}

/** Format instructions, shown whenever a caption cannot be used. */
export const CAPTION_FORMAT_HELP = [
  'Videoni caption bilan yuboring:',
  '',
  '1-qator — kino nomi',
  '2-qator — reyting (ixtiyoriy)',
  'qolgani — tavsif (ixtiyoriy)',
  '',
  'Masalan:',
  'Interstellar',
  '8.6',
  'Kosmosga sayohat haqida film.',
].join('\n');

/**
 * The video arrived without a usable caption.
 *
 * The user message repeats the expected format rather than only saying "wrong",
 * because the admin has already uploaded the file and needs to know what to fix
 * before sending it again.
 */
export class InvalidCaptionError extends AppError {
  readonly userMessage: string;

  constructor(problem: string) {
    super(`Caption rejected: ${problem}`);
    this.userMessage = `❌ ${problem}\n\n${CAPTION_FORMAT_HELP}`;
  }
}

/**
 * A command was called with arguments that could not be used.
 *
 * The usage line is part of the user message: an admin who mistyped needs the
 * correct shape in front of them, not a bare rejection.
 */
export class InvalidCommandError extends AppError {
  readonly userMessage: string;

  constructor(problem: string, usage: string) {
    super(`Command rejected: ${problem}`);
    this.userMessage = [`❌ ${problem}`, '', usage].join('\n');
  }
}
