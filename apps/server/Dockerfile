FROM oven/bun:1.4.4-debian AS base

FROM base AS prune
RUN bun add -g turbo@2.10.11
WORKDIR /app
COPY . .
RUN turbo prune server --docker

FROM base AS install
WORKDIR /app
COPY --from=prune /app/out/json/ .
COPY --from=prune /app/out/bun.lock ./bun.lock
RUN bun install --frozen-lockfile --ignore-scripts --linker=hoisted

# Building on the install stage saves a copy of node_modules, which took longer than the web build.
FROM install AS build
# Bun inlines process.env.NODE_ENV at bundle time; without this the compiled
# binary is permanently in development mode regardless of runtime env.
ENV NODE_ENV=production
COPY --from=prune /app/out/full/ .

ARG SOURCE_COMMIT
ARG VITE_SERVER_URL
ARG VITE_TURNSTILE_SITE_KEY
ENV VITE_BUILD_ID=${SOURCE_COMMIT:-dev} \
    VITE_SERVER_URL=${VITE_SERVER_URL:?VITE_SERVER_URL_required} \
    VITE_TURNSTILE_SITE_KEY=${VITE_TURNSTILE_SITE_KEY:?VITE_TURNSTILE_SITE_KEY_required}
WORKDIR /app/apps/web
RUN bun run build

WORKDIR /app
RUN bun build --compile --minify --sourcemap ./apps/server/src/index.ts --outfile server

FROM gcr.io/distroless/base-debian12:nonroot AS runner

# Copy busybox as wget for health checks
# (busybox uses argv[0] to determine which applet to run)
COPY --from=busybox:1.36-musl /bin/busybox /usr/bin/wget

ENV NODE_ENV=production

ARG SOURCE_COMMIT
ENV BUILD_ID=${SOURCE_COMMIT:-dev}

ARG BUILD_APP_PORT=3000
ENV APP_PORT=${BUILD_APP_PORT}
EXPOSE ${APP_PORT}

WORKDIR /app

COPY --from=build /app/server .
COPY --from=build /app/apps/server/dist ./dist

ENTRYPOINT ["./server"]
