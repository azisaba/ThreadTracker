FROM node:24-bookworm-slim AS bot
WORKDIR /app
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/discord-bot/package.json apps/discord-bot/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
RUN corepack enable
RUN pnpm ci --prod -F @threadtracker/discord-bot -F @threadtracker/core -F @threadtracker/db
COPY packages/ packages/
WORKDIR /app/apps/discord-bot
COPY apps/discord-bot/index.ts apps/discord-bot/tracker-api.ts ./
USER node
CMD ["node", "index.ts"]
