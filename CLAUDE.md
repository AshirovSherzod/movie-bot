# CLAUDE.md — Movie Code Bot (Telegram)

This file defines the rules Claude Code must follow when generating or editing code in this repository. Read this before writing any code.

## 1. Project Overview

A Telegram bot that lets an admin upload movies (video + caption containing title, rating, description) directly to the bot. The bot generates a unique random code for each movie. Users retrieve movies by sending a code — no channel subscription required. Admin manages movies through bot commands (create/list/read/update/delete). Expected scale for v1: under 1,000 users — infrastructure choices below are deliberately kept simple for this scale, not over-engineered for growth that hasn't happened yet.

## 2. Tech Stack (v1)

| Concern             | Choice                                      | Why                                                           |
| ------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Runtime             | Node.js 22 LTS                              | Stable; also the minimum Prisma 7's toolchain accepts         |
| Language            | TypeScript (strict mode)                    | Type safety, matches existing skillset                        |
| Bot framework       | grammY                                      | Modern, typed, plugin ecosystem                               |
| Admin upload        | Video caption parsing (no extra dependency) | One message carries the video and its details — no multi-step |
| Rate limiting       | Custom middleware (no extra dependency)     | Prevents code brute-forcing (see Security)                    |
| Database            | PostgreSQL                                  | Relational data, matches existing experience                  |
| ORM                 | Prisma                                      | Type-safe queries, migrations, matches existing experience    |
| Env validation      | `zod`                                       | Fail fast on missing/invalid config at boot, not at runtime   |
| Logging             | `pino`                                      | Structured, leveled logging; cheap at this scale              |
| Linting             | ESLint (`@typescript-eslint`)               | Catch bugs and enforce style automatically                    |
| Formatting          | Prettier                                    | No manual style debates                                       |
| Testing             | `vitest`                                    | Fast, TS-native; cover services and utils, not full e2e in v1 |
| Bot connection mode | Long polling (not webhook)                  | No public HTTPS endpoint needed at this scale — simpler ops   |
| Hosting             | DigitalOcean Droplet + Docker Compose       | Full control, cheapest at this scale; image is built in CI    |

Do not introduce Redis, message queues, microservices, or a webhook server in v1 — none of these are justified below 1,000 users and they only add operational surface area.

## 3. System Design

Layered, one-way dependency flow:

```
Telegram Update
   -> Middleware (auth check, rate limit, logging)
   -> Handler (parses Telegram-specific input, calls a service, formats the reply)
   -> Service (business logic — code generation, validation rules, orchestration)
   -> Repository (Prisma queries only — no business logic here)
   -> Prisma Client -> PostgreSQL
```

Rules:

- Handlers never call Prisma directly. They call a service.
- Services never import grammY types (`Context`, etc). They take plain arguments and return plain data. This keeps business logic testable without mocking Telegram.
- Repositories only contain data access (CRUD-style methods). No business rules, no validation logic.
- Cross-cutting concerns (auth, rate-limit, logging, error handling) live in middleware, not scattered inside handlers.

## 4. SOLID — Applied to This Codebase

- **Single Responsibility**: A handler only translates a Telegram update into a service call and a reply. A service only implements one feature's business rules (e.g. `MovieService` handles movie logic, not admin-auth logic). A repository only does persistence for one entity.
- **Open/Closed**: Define a `MovieRepository` interface. The Prisma implementation (`PrismaMovieRepository`) implements it. If storage ever changes, only a new implementation is added — services and handlers stay untouched.
- **Liskov Substitution**: Any class implementing `MovieRepository` (e.g. a future in-memory test implementation) must be usable anywhere the interface is expected, with no special-casing by callers.
- **Interface Segregation**: Keep repository interfaces narrow and entity-specific (`MovieRepository`, `AdminRepository`) — never one large `DatabaseRepository` interface covering everything.
- **Dependency Inversion**: Services depend on repository _interfaces_, not on the Prisma client directly. Pass the repository into the service constructor (manual constructor injection — no DI framework needed at this scale).

## 5. Naming Conventions

- **Folders**: `kebab-case` — e.g. `movie-service`, `admin-handlers`
- **Files**: `kebab-case` with a role suffix — e.g. `movie.service.ts`, `movie.repository.ts`, `movie.handler.ts`, `auth.middleware.ts`, `code-generator.util.ts`, `movie.types.ts`
- **Classes & Interfaces**: `PascalCase` — e.g. `MovieService`, `MovieRepository` (no `I` prefix on interfaces — modern TS convention)
- **Functions & variables**: `camelCase`
- **Constants (true constants)**: `UPPER_SNAKE_CASE` — e.g. `MAX_CODE_ATTEMPTS`
- **Environment variables**: `UPPER_SNAKE_CASE` — e.g. `BOT_TOKEN`, `DATABASE_URL`
- **Prisma models**: `PascalCase`, singular — e.g. `Movie`. Fields: `camelCase` — e.g. `createdAt`. Map the actual Postgres table/column names to `snake_case` with `@@map` / `@map`, since that's the SQL-side convention even though the Prisma schema itself uses PascalCase/camelCase.

## 6. Folder Structure

```
src/
  bot/
    handlers/
      admin/        (create, list, read, update, delete handlers)
      user/          (code lookup handler)
    middlewares/      (auth, rate-limit, error, logging)
  services/
  repositories/
  db/
    prisma/            (schema.prisma, migrations/)
  config/                (env schema + typed config loader)
  utils/
  types/
index.ts                (entry point — bot init, middleware wiring)
```

## 7. Security Rules

- **Admin identification**: two levels. The single **superadmin** comes from `SUPERADMIN_ID` in the environment and is the root of trust — it is deliberately not a database row, because deleting that row, or losing the database, would leave nobody able to manage the bot. Ordinary **admins** are appointed by the superadmin through the bot and stored in the `admins` table, since a running process cannot rewrite its own environment. Never hardcode IDs inline in handler logic; go through `AdminService`.
- **Role boundaries**: an admin uploads, lists and edits movies. Deleting a movie and appointing or removing admins belong to the superadmin alone — both are irreversible in a way an edit is not. Enforce this in `AdminService` as well as in middleware, so the rule holds however the service is reached.
- **Brute-force protection**: movie codes are deliberately short — they start at one digit and grow a tier at a time — so the code is an easy-to-type identifier, not a secret. Rate-limit code lookups per user (e.g. max N attempts per minute); this slows enumeration but, at these lengths, cannot prevent it. Do not treat a code as an access control.
- **Code generation**: use Node's `crypto.randomInt`, not `Math.random`, for generating codes.
- **Input validation**: validate all user-facing input (code format, edit command arguments) with `zod` at the handler boundary, before it reaches a service.
- **SQL safety**: all queries go through Prisma's query builder — never raw string-concatenated SQL.
- **Secrets**: `BOT_TOKEN` and `DATABASE_URL` only in environment variables, never committed. `.env` must be in `.gitignore`.
- **Fail-fast config**: validate all required env vars with a `zod` schema at startup; crash immediately with a clear error if anything is missing, rather than failing later mid-request.
- **Logging**: never log the bot token, full `DATABASE_URL`, or raw admin IDs at info level.

## 8. Code Quality Rules

- `strict: true` in `tsconfig.json`. No `any` — use `unknown` and narrow, or define a proper type.
- Every handler validates its input before calling a service — services should be able to trust the data they receive.
- Use custom error classes (e.g. `MovieNotFoundError`, `InvalidCodeError`) caught by a single centralized error-handling middleware — no scattered try/catch with duplicated reply logic across handlers.
- Keep handlers thin: parsing input + calling one service method + formatting one reply. If a handler is doing more than that, the logic belongs in a service.

## 9. Required Environment Variables

```
BOT_TOKEN=
DATABASE_URL=
SUPERADMIN_ID=
ADMIN_IDS=
NODE_ENV=development|production
```

`SUPERADMIN_ID` is a single Telegram ID. When it is absent the first `ADMIN_IDS`
entry inherits the seat and boot logs a warning — a temporary bridge so an
existing deployment does not refuse to start the moment the variable is
introduced. `ADMIN_IDS` is otherwise unused now that admins live in the
database.
