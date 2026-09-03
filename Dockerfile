# syntax=docker/dockerfile:1

# --- build stage -------------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

# Install with the lockfile so the image matches what was tested.
COPY package.json package-lock.json ./
COPY prisma.config.ts ./
COPY src/db/prisma ./src/db/prisma
# `npm ci` runs the postinstall hook, which needs the schema — hence the copies above.
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# --- runtime stage -----------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY prisma.config.ts ./
COPY src/db/prisma ./src/db/prisma
# prisma is a runtime dependency here, not a dev tool: `migrate deploy`
# runs at container start, so the CLI must survive --omit=dev.
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

# Don't run as root.
USER node

CMD ["npm", "run", "start:migrate"]
