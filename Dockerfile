FROM node:24-bookworm-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/discord-bot/package.json apps/discord-bot/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json

FROM manifests AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm ci
COPY tsconfig.json ./
COPY apps/web/ apps/web/
COPY packages/ packages/
RUN npm run build

FROM manifests AS runtime
ENV NODE_ENV=production \
    DATABASE_PATH=/data/threadtracker.sqlite \
    NEXT_TELEMETRY_DISABLED=1
RUN npm ci --omit=dev \
    && mkdir -p /data \
    && chown node:node /data
COPY packages/ packages/
USER node

FROM runtime AS bot
WORKDIR /app/apps/discord-bot
COPY apps/discord-bot/index.ts ./
CMD ["node", "index.ts"]

FROM runtime AS web
WORKDIR /app/apps/web
COPY --chown=node:node --from=build /app/apps/web/.next ./.next
COPY apps/web/next.config.mjs ./
EXPOSE 3000
CMD ["node", "../../node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
