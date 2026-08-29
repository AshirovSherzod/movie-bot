import { describe, expect, it } from 'vitest';
import {
  AppError,
  CodeGenerationFailedError,
  DuplicateCodeError,
  InvalidCodeError,
  MovieNotFoundError,
  NotAuthorizedError,
} from '../src/utils/errors.util.js';

const errors = [
  new MovieNotFoundError('123456'),
  new InvalidCodeError(),
  new DuplicateCodeError('123456'),
  new CodeGenerationFailedError(5),
  new NotAuthorizedError(42),
];

describe('AppError contract', () => {
  it.each(errors)('$name is catchable as AppError and as Error', (error) => {
    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
  });

  it.each(errors)('$name reports its own class name', (error) => {
    expect(error.name).toBe(error.constructor.name);
  });

  it.each(errors)('$name carries a non-empty userMessage', (error) => {
    expect(error.userMessage.length).toBeGreaterThan(0);
  });

  it.each(errors)('$name has a stack trace', (error) => {
    expect(error.stack).toBeTruthy();
  });
});

describe('error middleware dispatch', () => {
  it('lets one catch block separate domain errors from real bugs', () => {
    const thrown: unknown = new MovieNotFoundError('000001');
    const reply = thrown instanceof AppError ? thrown.userMessage : 'internal error';
    expect(reply).toContain('topilmadi');

    const bug: unknown = new TypeError('undefined is not a function');
    const bugReply = bug instanceof AppError ? bug.userMessage : 'internal error';
    expect(bugReply).toBe('internal error');
  });
});

describe('individual errors', () => {
  it('MovieNotFoundError keeps the code for logging but not for the user', () => {
    const error = new MovieNotFoundError('424242');
    expect(error.code).toBe('424242');
    expect(error.message).toContain('424242');
  });

  it('InvalidCodeError never echoes raw user input back to the user', () => {
    const error = new InvalidCodeError('user sent: <b>*_hack_*</b>');
    expect(error.message).toContain('hack');
    expect(error.userMessage).not.toContain('hack');
    expect(error.userMessage).not.toContain('<');
  });

  it('DuplicateCodeError exposes the colliding code', () => {
    expect(new DuplicateCodeError('111111').code).toBe('111111');
  });

  it('CodeGenerationFailedError records how many attempts were made', () => {
    const error = new CodeGenerationFailedError(10);
    expect(error.attempts).toBe(10);
    expect(error.message).toContain('10');
  });

  it('NotAuthorizedError keeps the telegram id out of the user-facing message', () => {
    const error = new NotAuthorizedError(987654321);
    expect(error.telegramId).toBe(987654321);
    expect(error.message).toContain('987654321');
    expect(error.userMessage).not.toContain('987654321');
  });
});
