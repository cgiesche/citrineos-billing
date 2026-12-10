# One image, one Node.js process: API, login and the built web UI (ADR 0008).

# The web UI is built once, on the build machine's own architecture: its
# output is static files, the same for every target.
FROM --platform=$BUILDPLATFORM node:26-alpine AS web
WORKDIR /app
RUN npm install --global pnpm@11.13.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN pnpm build

FROM node:26-alpine AS dependencies
WORKDIR /app
RUN npm install --global pnpm@11.13.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY --from=dependencies /app/node_modules ./node_modules
# Node runs the TypeScript sources directly; there is no server build.
COPY src/server ./src/server
COPY src/shared ./src/shared
COPY migrations ./migrations
COPY --from=web /app/dist/web ./dist/web
USER node
EXPOSE 3000
CMD ["node", "src/server/main.ts"]
