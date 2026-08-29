# Movie Code Bot

Telegram bot: admin kino yuklaydi, bot unga noyob 6 xonali kod beradi,
foydalanuvchi kodni yuborib kinoni oladi. Kanalga obuna talab qilinmaydi.

Arxitektura, qoidalar va konvensiyalar: [CLAUDE.md](CLAUDE.md)

## Stack

Node.js 20 LTS · TypeScript (strict) · grammY · PostgreSQL · Prisma · zod · pino · vitest

## Ishga tushirish

```bash
npm install
cp .env.example .env      # BOT_TOKEN va ADMIN_IDS ni to'ldiring
npm run db:up             # lokal Postgres (Docker)
npm run db:migrate
npm run dev
```

## Buyruqlar

| Buyruq                      | Vazifasi                             |
| --------------------------- | ------------------------------------ |
| `npm run dev`               | Botni watch rejimida ishga tushirish |
| `npm run build`             | `dist/` ga kompilyatsiya             |
| `npm test`                  | Testlar (vitest)                     |
| `npm run lint`              | ESLint                               |
| `npm run format`            | Prettier                             |
| `npm run typecheck`         | Tiplarni tekshirish                  |
| `npm run db:up` / `db:down` | Lokal Postgres konteyneri            |
| `npm run db:migrate`        | Prisma migratsiyasi                  |

## Holat

Ishlab chiqilmoqda. Bajarilgan qadamlar uchun Issues bo'limiga qarang.
