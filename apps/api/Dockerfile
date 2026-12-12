FROM oven/bun:1 AS base
WORKDIR /app

FROM base AS install
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN bun install --frozen-lockfile

FROM base AS release
COPY --from=install /app/node_modules ./node_modules
COPY --from=install /app/bun.lock ./bun.lock
COPY --from=install /app/package.json ./package.json

COPY apps/api ./apps/api

WORKDIR /app/apps/api
ENV NODE_ENV=production

EXPOSE 8080
CMD ["bun", "src/index.ts"]
