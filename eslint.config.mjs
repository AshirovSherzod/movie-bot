// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier/flat';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'src/db/prisma/migrations/**'],
  },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // ---- CLAUDE.md §8: Code Quality ----
  {
    files: ['**/*.ts'],
    rules: {
      // No `any` — use `unknown` and narrow (§8)
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',

      // Async correctness — easy to get wrong in bot handlers
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/return-await': ['error', 'always'],

      // Custom error classes must extend Error (§8)
      '@typescript-eslint/only-throw-error': 'error',

      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'inline-type-imports',
          // `typeof import('node:crypto')` is how vitest types importOriginal()
          disallowTypeAnnotations: false,
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],

      // §7: never log secrets — force pino instead of console
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },

  // ---- CLAUDE.md §5: Naming Conventions ----
  {
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/naming-convention': [
        'error',
        // Classes, interfaces, type aliases, enums -> PascalCase, no `I` prefix
        {
          selector: ['class', 'interface', 'typeAlias', 'enum', 'typeParameter'],
          format: ['PascalCase'],
          custom: { regex: '^I[A-Z]', match: false },
        },
        // Functions & methods -> camelCase
        { selector: ['function', 'classMethod', 'typeMethod'], format: ['camelCase'] },
        // Variables -> camelCase, or UPPER_SNAKE_CASE for true constants
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE'],
          leadingUnderscore: 'allow',
        },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        // Object properties are unrestricted (Telegram/Prisma payloads use snake_case)
        { selector: 'objectLiteralProperty', format: null },
      ],
    },
  },

  // ---- CLAUDE.md §3: one-way dependency flow, enforced ----
  {
    files: ['src/bot/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@prisma/client',
              message:
                'Handlers never call Prisma directly (CLAUDE.md §3). Call a service instead.',
            },
          ],
          patterns: [
            {
              group: ['**/repositories/*', '**/db/client*'],
              message:
                'Handlers never touch the data layer (CLAUDE.md §3). Call a service instead.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/services/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'grammy',
              message:
                'Services never import grammY types (CLAUDE.md §3). Take plain arguments, return plain data.',
            },
            {
              name: '@prisma/client',
              message:
                'Services depend on repository interfaces, not on Prisma (CLAUDE.md §4, Dependency Inversion).',
            },
          ],
          patterns: [
            {
              group: ['@grammyjs/*', '**/bot/**'],
              message: 'Services must stay free of Telegram concerns (CLAUDE.md §3).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/repositories/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['grammy', '@grammyjs/*', '**/bot/**', '**/services/**'],
              message: 'Repositories contain data access only — no business rules (CLAUDE.md §3).',
            },
          ],
        },
      ],
    },
  },

  // BotContext is currently an alias of grammY's Context, which makes every
  // `MiddlewareFn<BotContext>` look redundant to this rule. The indirection is
  // deliberate: it is the documented seam where a plugin flavor gets added, and
  // spelling it out now means no handler signature has to change later.
  {
    files: ['src/bot/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unnecessary-type-arguments': 'off',
    },
  },

  // ---- Config files & tests ----
  {
    files: ['src/config/**/*.ts', 'src/index.ts'],
    rules: {
      'no-console': 'off', // fail-fast boot errors before the logger exists (§7)
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },

  // Plain JS config files (this file included) get no type-aware linting
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  // Must stay last: turns off every rule Prettier owns
  prettier,
);
