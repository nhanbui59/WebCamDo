# ==============================================================================
# Multi-stage Dockerfile for @webcamdo/api (Isolated & Hardened)
# ==============================================================================
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV TZ="Asia/Ho_Chi_Minh"
RUN corepack enable

FROM base AS builder
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@webcamdo/api...

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV API_BIND_HOST="0.0.0.0"
RUN mkdir -p /app/apps/api/.data && chown -R node:node /app/apps/api/.data
USER node
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages ./packages
COPY --from=builder --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json

EXPOSE 4000
CMD ["node", "apps/api/dist/main.http.js"]
