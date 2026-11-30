# syntax=docker/dockerfile:1
# Dictora — one container: Hono API + static pages + SQLite on /data.
# Contract: docs/integration.md §4.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build

# better-sqlite3 ships prebuilt binaries. --ignore-scripts skips node-gyp; the last
# line loads the binary on this base so the build fails early if it does not fit.
FROM node:22-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && node -e "new (require('better-sqlite3'))(':memory:').close()"

FROM node:22-slim
ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8080
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY prompts/runtime ./prompts/runtime
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Node is PID 1 so it receives SIGTERM directly (npm would not forward it).
CMD ["node", "server/main.ts"]
