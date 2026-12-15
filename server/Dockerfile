# syntax=docker/dockerfile:1

# 构建阶段：装依赖 → 构建前端 dist → 打包服务端为单文件 ESM。
FROM node:22-alpine AS build
WORKDIR /app
ENV CI=1

COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm build:server

# 运行阶段：只保留构建产物，不带 node_modules、源码与工具链。
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8788 \
    DATA_DIR=/data \
    PUBLIC_DIR=/app/dist

# Node 22 内置 node:sqlite（实验特性），无需 better-sqlite3 与编译工具链。
COPY --from=build /app/server/dist/index.js ./server/index.js
COPY --from=build /app/server/dist/index.js.map ./server/index.js.map
COPY --from=build /app/dist ./dist

RUN mkdir -p /data && chown -R node:node /data
USER node

EXPOSE 8788
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8788)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
