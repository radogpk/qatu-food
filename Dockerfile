# Etapa 1: dependencias y compilación
FROM node:24-slim AS builder
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV QATU_STANDALONE=1
RUN pnpm run build

# Etapa 2: imagen final mínima sin herramientas de compilación ni privilegios de root
FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_MANUAL_SIG_HANDLE=1
RUN addgroup --system --gid 1001 qatu && adduser --system --uid 1001 qatu
COPY --from=builder --chown=qatu:qatu /app/.next/standalone ./
COPY --from=builder --chown=qatu:qatu /app/.next/static ./.next/static
COPY --from=builder --chown=qatu:qatu /app/public ./public
COPY --from=builder --chown=qatu:qatu /app/db ./db
COPY --from=builder --chown=qatu:qatu /app/scripts ./scripts
COPY --from=builder --chown=qatu:qatu /app/src ./src
USER qatu
EXPOSE 3000
CMD ["node", "server.js"]
