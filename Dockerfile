FROM node:20-bookworm-slim
WORKDIR /app
# Build tools only in case better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && mkdir -p /app/data && chown -R node:node /app/data
ENV NODE_ENV=production DB_PATH=/app/data/app.db PORT=3001
USER node
EXPOSE 3001
CMD ["npx", "tsx", "server/index.ts"]
