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
TypeScript kompilyatsiyasi xotirani tugatadi. `main` ga har push'da
GitHub Actions image'ni qurib GHCR'ga yuklaydi, server esa faqat `pull` qiladi.

`.env` serverda `/opt/movie-bot/.env` da, `chmod 600`, root egaligida turadi.
Image ichiga hech qachon tushmaydi (`.dockerignore`).

### Bir martalik sozlash

Server tayyor bo'lishi kerak: swap, Docker, `ufw`, va `/opt/movie-bot/.env`
ichida `POSTGRES_PASSWORD`.

1. **GHCR uchun token.** github.com/settings/tokens → classic token, faqat
   `read:packages` ruxsati bilan. Serverda:

   ```bash
   echo TOKEN | docker login ghcr.io -u AshirovSherzod --password-stdin
   ```

2. **Sirlarni qo'shish** — `/opt/movie-bot/.env` ga:

   ```
   BOT_TOKEN=...
   ADMIN_IDS=...
   ```

   `POSTGRES_PASSWORD` allaqachon shu yerda. `DATABASE_URL` yozilmaydi —
   uni compose fayli servis nomidan yasaydi.

3. **Compose faylini qo'yish:** `deploy/docker-compose.prod.yml` mazmunini
   `/opt/movie-bot/docker-compose.yml` ga ko'chiring.

4. **Ishga tushirish:**

   ```bash
   cd /opt/movie-bot && docker compose pull && docker compose up -d
   docker compose logs -f bot
   ```

   `bot started` ko'rinsa tayyor.

### Har safargi deploy

`main` ga merge → CI image quradi → serverda:

```bash
cd /opt/movie-bot && docker compose pull && docker compose up -d
```

Migratsiyalar konteyner ishga tushganda avtomatik qo'llanadi.

### Backup

`deploy/backup.sh` bazani **haftada bir marta** nusxalaydi (haftalik 8 hafta,
oylik 12 oy saqlanadi).

Skript `cron.daily` ga o'rnatiladi, lekin ish faqat haftada bir marta
bajariladi — ISO hafta dushanbadan boshlanadi, ya'ni odatda dushanba kuni.
Har kuni ishga tushishi tiklanish uchun: dushanba kuni server o'chiq bo'lsa
yoki Telegram ishlamasa, seshanba kuni davom etadi. `cron.weekly` bo'lganida
bitta yomon dushanba butun haftaga tushardi.

O'rnatish (bir marta):

```bash
install -m 755 deploy/backup.sh /etc/cron.daily/movie-bot-backup
/etc/cron.daily/movie-bot-backup && ls -R /opt/movie-bot/backups
```

Tiklash (bot to'xtatilgan holda, bo'sh sxemaga):

```bash
docker compose stop bot
docker exec -i movie-bot-postgres psql -U movie_bot -d movie_bot   -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
gunzip -c /opt/movie-bot/backups/weekly/2026-W37.sql.gz   | docker exec -i movie-bot-postgres psql -U movie_bot -d movie_bot
docker compose start bot
```

Nusxada `_prisma_migrations` ham bor, shuning uchun tiklashdan keyin Prisma
migratsiyalarni qaytadan qo'llashga urinmaydi.

#### Telegram orqali yuborish

Har haftalik nusxa superadminga bot orqali yuboriladi. Aynan shu narsa
droplet yo'qolganda ham ma'lumotni saqlaydi — fayl Telegram serverida qoladi.

`BOT_TOKEN` va `SUPERADMIN_ID` `/opt/movie-bot/.env` dan o'qiladi. Ular
bo'lmasa yuborish o'tkazib yuboriladi, backup esa baribir olinadi.

Yuborish muvaffaqiyatli bo'lgandagina `.sent` belgisi qo'yiladi, ya'ni
qulasa — ertangi ishga tushirish o'sha haftaning faylini qayta yuborishga
urinadi. Takroriy yuborish bo'lmaydi.

> **Eslatma:** nusxa butun bazani o'z ichiga oladi — barcha kinolar, kodlar
> va admin ID lari. U Telegram'da muddatsiz saqlanadi. Telegram hisobingiz
> xavf ostida qolsa, baza ham shunday.

Qo'lda ham tortib olsa bo'ladi:

```powershell
scp -r root@SERVER_IP:/opt/movie-bot/backups .
```

### Orqaga qaytarish

Har bir build commit SHA bilan ham teglanadi:

```bash
docker compose down bot
docker run -d --name movie-bot ... ghcr.io/ashirovsherzod/movie-bot:<SHA>
```

Yoki compose faylidagi `:latest` ni `:<SHA>` ga almashtiring.

> **Diqqat:** bot serverda ishlayotganda lokalda `npm run dev` qilmang —
> ikkalasi bir tokenni tortishtiradi va 409 Conflict beradi. Lokal ishlash
> uchun @BotFather'dan alohida dev bot oching.
