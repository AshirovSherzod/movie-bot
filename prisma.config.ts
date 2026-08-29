import { defineConfig, env } from 'prisma/config';

// Prisma 7 no longer auto-loads .env. Node 20+ can do it natively — no dotenv dependency.
// In production (Railway) the vars are already in the environment, so a missing file is fine.
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file — rely on the real environment
}

// Prisma 7 reads the connection URL from here, not from schema.prisma.
// The runtime client gets its connection through a driver adapter (src/db/client.ts).
export default defineConfig({
  schema: 'src/db/prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL'),
  },
});
