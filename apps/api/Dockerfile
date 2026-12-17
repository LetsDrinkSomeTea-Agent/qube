FROM oven/bun:1 AS base
WORKDIR /app

FROM base AS install
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN bun install --frozen-lockfile

FROM base AS release
# Der Tunnel-Container nutzt dieses Image (WireGuard + Routing + nftables, siehe apps/tunnel)
RUN apt-get update \
  && apt-get install -y --no-install-recommends wireguard-tools iproute2 nftables \
  && rm -rf /var/lib/apt/lists/*
COPY --from=install /app/node_modules ./node_modules
COPY --from=install /app/bun.lock ./bun.lock
COPY --from=install /app/package.json ./package.json

COPY apps/api ./apps/api
COPY apps/tunnel/entrypoint.sh /app/apps/tunnel/entrypoint.sh

WORKDIR /app/apps/api
ENV NODE_ENV=production

EXPOSE 8080
CMD ["bun", "src/index.ts"]
