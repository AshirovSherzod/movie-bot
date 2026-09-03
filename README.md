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

## Deploy (Railway)

Bot long polling ishlatadi — HTTP endpoint yo'q, port ochilmaydi.

1. Railway'da yangi proyekt → **Deploy from GitHub repo**
2. Proyektga **PostgreSQL** qo'shing — u `DATABASE_URL` ni avtomatik beradi
3. Qolgan o'zgaruvchilarni qo'lda kiriting:

   | O'zgaruvchi | Qiymat                               |
   | ----------- | ------------------------------------ |
   | `BOT_TOKEN` | @BotFather bergan token              |
   | `ADMIN_IDS` | Admin Telegram ID'lari, vergul bilan |
   | `NODE_ENV`  | `production`                         |

4. Deploy avtomatik boshlanadi. `start:migrate` skripti har ishga tushishda
   `prisma migrate deploy` ni bajaradi, keyin botni ishga tushiradi.

> **Muhim:** `numReplicas` 1 bo'lib qolishi shart. Telegram bitta bot uchun
> faqat bitta `getUpdates` iste'molchisiga ruxsat beradi — ikkinchi replika
> 409 Conflict xatosini keltirib chiqaradi.

## Holat

Ishlab chiqilmoqda. Bot hozircha faqat `/start` ga javob beradi —
kino yuklash va kod bo'yicha qidirish hali yozilmagan.
Bajarilgan qadamlar uchun Issues bo'limiga qarang.
