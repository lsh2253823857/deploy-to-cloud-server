# Dockerfile 模板（Node/Next.js 多阶段构建）

FROM node:20-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN mkdir -p public
ENV NODE_ENV=production
RUN npm run build

FROM node:20-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts ./scripts

# 若有后端子目录，按需添加：
# COPY backend ./backend
# RUN npm install --prefix backend --omit=dev

RUN mkdir -p data uploads

EXPOSE 3000
CMD ["node", "scripts/start.js"]

# 注意：
# 1. 按项目结构调整 COPY 路径
# 2. public/ 必须存在（可为空 .gitkeep）
# 3. .dockerignore 排除 node_modules、.git、本地 uploads
