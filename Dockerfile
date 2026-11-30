# syntax=docker/dockerfile:1

# ---- deps + TypeScript build ----
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Toolchain only as a fallback in case a prebuilt better-sqlite3/argon2 binary is unavailable.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY backend/src ./backend/src
RUN npm run build && npm prune --omit=dev

# ---- pinned, integrity-checked EmulatorJS ----
FROM debian:bookworm-slim AS emulatorjs
ARG EJS_VERSION=4.2.3
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl openssl && rm -rf /var/lib/apt/lists/*
COPY scripts/fetch-emulatorjs.sh /fetch-emulatorjs.sh
RUN EJS_VERSION="$EJS_VERSION" sh /fetch-emulatorjs.sh /emulatorjs

# ---- runtime ----
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    DATA_DIR=/data \
    FRONTEND_DIR=/app/frontend \
    PORT=3000 \
    HOST=0.0.0.0
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY frontend ./frontend
COPY --from=emulatorjs /emulatorjs ./frontend/vendor/emulatorjs
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "dist/server.js"]
