# 部署参考手册

## 策略选择

```
开始部署
    │
    ├─ 项目含原生 Node 模块（sharp/bcrypt/sqlite3）？
    │       └─ 是 → 必须 Docker 或服务器 npm ci（不要上传 Windows node_modules）
    │
    ├─ 本机有 Docker Desktop？
    │       ├─ 是 → 【推荐】本机构建 + save + 上传 + load
    │       └─ 否 → 上传源码 + 服务器 npm ci + PM2/systemd（需足够内存）
    │
    ├─ 服务器内存 < 4GB？
    │       └─ 是 → 禁止服务器 docker build / npm run build
    │
    └─ 纯静态站点？
            └─ scp/rsync 上传到 /var/www 或 nginx 目录
```

## 架构图

```
本地 Windows                          Linux 云服务器
┌─────────────────────┐              ┌──────────────────────────┐
│ Docker Desktop      │   SSH/SFTP   │ Docker Engine（仅运行时）  │
│ docker build        │ ──────────►  │ docker load -i xxx.tar   │
│ docker save → .tar  │              │ docker compose up -d     │
└─────────────────────┘              │ 持久化卷：.env/db/uploads │
                                     └──────────────────────────┘
```

## Dockerfile 要点（Node/Next.js）

```dockerfile
# 多阶段：builder 跑 npm run build，runner 只带产物
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
# ... 其余静态文件与后端代码
EXPOSE 3000
CMD ["node", "scripts/start.js"]
```

**检查清单：**
- [ ] `public/` 目录存在（可为空）
- [ ] `.dockerignore` 排除 `node_modules`、`.git`、本地 uploads
- [ ] 生产环境变量通过 volume 挂载 `.env`，不打进镜像

## docker-compose.prod.yml 要点

```yaml
services:
  app:
    image: my-app:deploy      # 预构建镜像，不要写 build: .
    container_name: my-app
    ports:
      - '3000:3000'
    environment:
      - NODE_ENV=production
      - HOSTNAME=0.0.0.0
      - PORT=3000
    volumes:
      - ./.env:/app/.env:ro
      - ./data:/app/data
    restart: unless-stopped
```

## 部署脚本结构（deploy-local-docker.js）

1. **配置区** — `DEPLOY_HOST/USER/PASS/DIR`、`IMAGE`、`DOCKER_BIN`
2. **waitForDocker()** — Windows 自动启动 Docker Desktop，轮询 `docker info`
3. **buildImage()** — `docker pull` 重试 → `docker build --platform linux/amd64` → `docker save`
4. **packConfig()** — 打包 compose + .env + 数据目录占位
5. **deployToServer()** — ssh2 SFTP 上传 → 远程 bash：
   - 安装 Docker（若无）
   - 备份持久化数据
   - `docker load` + `docker compose up -d`
   - curl 健康检查

## 远程运维命令

```bash
ssh root@HOST

docker ps --filter name=APP
docker logs APP --tail 50
docker restart APP

# 仅改 .env，无需重新构建
vi /opt/APP/.env && docker restart APP

# 清理磁盘
docker system prune -f
rm /tmp/*-image.tar
```

## 安全组（火山云 / 阿里云 / 腾讯云通用）

| 端口 | 用途 |
|------|------|
| 22 | SSH |
| APP_PORT | Web 应用 |

## 维护文档应包含

1. Agent 维护清单（逐步 checkbox）
2. 服务器凭据与 URL
3. 部署架构说明
4. 一键部署命令
5. 手动部署备用步骤
6. 持久化目录表
7. 安全组端口
8. 常见问题
9. 关键文件索引
10. 部署历史记录

## 反模式（本次踩坑总结）

| 反模式 | 原因 |
|--------|------|
| 在 2GB 服务器 `docker compose build` | OOM / 极慢 |
| 上传 Windows node_modules 到 Linux | 原生模块平台不兼容 |
| 服务器无 Docker 却跑 compose build 脚本 | `docker: command not found` |
| shell 脚本 CRLF | `pipefail: invalid option` |
| 忘记安全组 | 内网 200 外网超时 |
| 部署覆盖 database/.env | 丢用户数据和配置 |

## 备用方案：无 Docker 原生部署

仅当无法使用 Docker 时：

1. 本机 `npm run build`（仅 .next 等跨平台产物）
2. tar 上传源码 + `.next`，**不含** node_modules
3. 服务器 `npm ci --omit=dev`（在 Linux 编译原生模块）
4. `nohup node scripts/start.js` 或 PM2/systemd

脚本模板见 `templates/deploy-native-remote.js`（简化版）。
