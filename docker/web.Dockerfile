# ==============================================================================
# Multi-stage Dockerfile for Next.js apps (@webcamdo/web-pos & @webcamdo/web-portal)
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
ARG APP_NAME=web-portal
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG NEXT_PUBLIC_PORTAL_URL=http://localhost:3000
ARG NEXT_PUBLIC_GTM_ID=
ARG NEXT_PUBLIC_GA4_ID=
ARG NEXT_PUBLIC_GOOGLE_ADS_ID=
ARG NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL=
ARG NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL=
ARG NEXT_PUBLIC_GOOGLE_ADS_ZALO_LABEL=
ARG NEXT_PUBLIC_META_PIXEL_ID=
ARG NEXT_PUBLIC_TIKTOK_PIXEL_ID=
ARG NEXT_PUBLIC_ZALO_PIXEL_ID=
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NEXT_PUBLIC_PORTAL_URL=${NEXT_PUBLIC_PORTAL_URL}
ENV NEXT_PUBLIC_GTM_ID=${NEXT_PUBLIC_GTM_ID}
ENV NEXT_PUBLIC_GA4_ID=${NEXT_PUBLIC_GA4_ID}
ENV NEXT_PUBLIC_GOOGLE_ADS_ID=${NEXT_PUBLIC_GOOGLE_ADS_ID}
ENV NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL=${NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL}
ENV NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL=${NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL}
ENV NEXT_PUBLIC_GOOGLE_ADS_ZALO_LABEL=${NEXT_PUBLIC_GOOGLE_ADS_ZALO_LABEL}
ENV NEXT_PUBLIC_META_PIXEL_ID=${NEXT_PUBLIC_META_PIXEL_ID}
ENV NEXT_PUBLIC_TIKTOK_PIXEL_ID=${NEXT_PUBLIC_TIKTOK_PIXEL_ID}
ENV NEXT_PUBLIC_ZALO_PIXEL_ID=${NEXT_PUBLIC_ZALO_PIXEL_ID}
RUN pnpm turbo run build --filter=@webcamdo/${APP_NAME}...
RUN mkdir -p /app/apps/${APP_NAME}/public

FROM base AS runner
ARG APP_NAME=web-portal
ENV APP_TARGET=${APP_NAME}
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME="0.0.0.0"
USER node
COPY --from=builder --chown=node:node /app/apps/${APP_NAME}/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/${APP_NAME}/.next/static ./apps/${APP_NAME}/.next/static
COPY --from=builder --chown=node:node /app/apps/${APP_NAME}/public ./apps/${APP_NAME}/public

EXPOSE 3000
CMD ["sh", "-c", "node apps/${APP_TARGET}/server.js"]
