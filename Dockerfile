FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json ./
COPY src/ ./src/
COPY mock-api/ ./mock-api/

RUN npm run build

# ─── Production Stage ────────────────────────────────────────────────────────

FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

EXPOSE 3000 3001

# Default command (can be overridden in docker-compose)
CMD ["node", "dist/src/server.js"]
