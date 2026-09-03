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

## Buyruqlar (Telegram)

| Buyruq                                                   | Kim uchun   |
| -------------------------------------------------------- | ----------- |
| `/start`, `/help`                                        | Hamma       |
| 6 xonali kod yuborish                                    | Hamma       |
| Video + caption yuborish                                 | Faqat admin |
| `/list`, `/get`, `/edit`, `/delete`, `/upload`, `/admin` | Faqat admin |

Yuklash caption'i: 1-qator nomi, 2-qator reyting (ixtiyoriy, raqam bo'lsa),
qolgani tavsif.

## Deploy

Maqsad: DigitalOcean droplet, Docker Compose bilan (bot + Postgres).

Bot long polling ishlatadi — HTTP endpoint yo'q, port ochilmaydi va
**bir vaqtda faqat bitta nusxa ishlashi shart**. Telegram bitta bot uchun
faqat bitta `getUpdates` iste'molchisiga ruxsat beradi; ikkinchisi
409 Conflict beradi.

Image serverda emas, CI'da quriladi: 1 GB RAM'li droplet'da `npm ci` va
TypeScript kompilyatsiyasi xotirani tugatadi.

> **Holat:** deploy quvuri hali sozlanmagan — image registry'ga yuklanmaydi
> va serverda bot konteyneri yo'q. Kod tayyor, deploy tayyor emas.

`.env` serverda `/opt/movie-bot/.env` da, `chmod 600`, root egaligida turadi.
Image ichiga hech qachon tushmaydi (`.dockerignore`).
