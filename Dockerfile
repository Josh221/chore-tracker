# ---- Build stage: install deps (compiles better-sqlite3 if no prebuilt) ----
FROM node:18-bookworm-slim AS deps
WORKDIR /app

# Build tools, in case better-sqlite3 needs to compile from source
# (e.g. on ARM / Raspberry Pi). On x86_64 a prebuilt binary is used and
# these are simply not exercised.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ---- Runtime stage: slim image with just node + app + deps ----
FROM node:18-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
# DB lives on a mounted volume so data survives container rebuilds/removal
ENV DB_PATH=/app/data/chores.db

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server.js db.js ./
COPY public ./public

# The data dir is a mount point for the volume; create it so first run works
RUN mkdir -p /app/data
VOLUME ["/app/data"]

EXPOSE 4000
CMD ["node", "server.js"]
