import { defineConfig } from 'prisma/config';

// Prisma 7 no longer auto-loads .env. Node 20+ can do it natively — no dotenv
// dependency. In CI, in a Docker build and on the server the vars are already in
// the environment (or genuinely absent), so a missing file is fine.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file — rely on the real environment
}

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'src/db/prisma/schema.prisma',
  // Declared only when it exists. `prisma generate` needs no connection, and it
  // runs on postinstall during CI and image builds where no database is
  // configured — requiring the URL here would break every build.
  // The migrate commands still fail loudly if it is missing.
  ...(databaseUrl === undefined || databaseUrl === '' ? {} : { datasource: { url: databaseUrl } }),
});
