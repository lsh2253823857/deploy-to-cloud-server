---
name: deploy-to-cloud-server
description: >-
  将本地项目部署到云服务器（SSH/SFTP）。本机 Docker 构建镜像 → docker save 上传 →
  服务器 docker load 启动。适用于 Windows + Docker Desktop + Linux 云服务器的 Node/Next.js
  全栈项目。触发词：部署到云服务器、上传云服务器、docker 部署、远程部署、火山云部署、
  服务器维护、docker load、一键部署。
---

# 本地项目部署到云服务器

## 核心原则

**在本机构建，在服务器运行** — 不在低内存云服务器上 `npm run build` 或 `docker compose build`。

| 场景 | 策略 |
|------|------|
| Node/Next + 原生依赖（sharp 等） | 本机 `docker build` → `docker save` → 上传 → `docker load` |
| 服务器无 Docker | 首次部署自动安装 Docker 运行时（`get.docker.com`），仅 load/run |
| 服务器 < 4GB 内存 | 禁止服务器端构建；本机构建后上传 |
| 纯静态/HTML | 直接 SFTP/scp 上传，无需 Docker |
| Windows 的 node_modules | **不能**直接上传到 Linux，必须在 Linux 环境构建或容器化 |

## Agent 工作流

复制此清单并逐项完成：

```
部署进度：
- [ ] 1. 收集凭据：IP、SSH 用户/密码、应用端口、安全组
- [ ] 2. 探测服务器：node/docker/内存/端口占用
- [ ] 3. 确认本机 Docker Desktop 可用
- [ ] 4. 准备 Dockerfile + docker-compose.prod.yml + 部署脚本
- [ ] 5. 本机构建并部署
- [ ] 6. 服务器内网健康检查
- [ ] 7. 确认安全组放行应用端口
- [ ] 8. 写入项目维护文档 docs/云服务器部署维护记录.md
```

### 步骤 1：收集信息

向用户确认或从已有文档读取：

| 变量 | 示例 |
|------|------|
| `DEPLOY_HOST` | `118.196.123.149` |
| `DEPLOY_USER` | `root` |
| `DEPLOY_PASS` | （密码） |
| `DEPLOY_DIR` | `/opt/my-app` |
| `APP_PORT` | `3000` |
| `IMAGE_NAME` | `my-app:deploy` |
| `CONTAINER_NAME` | `my-app` |

### 步骤 2：探测服务器

用 SSH 执行（可用 `scripts/remote-exec.js` 或 ssh2）：

```bash
uname -a; free -h; df -h /
command -v docker node npm || true
ss -tlnp | grep -E ':22|:PORT' || true
```

根据结果选择策略（见 [reference.md](reference.md#策略选择)）。

### 步骤 3：准备项目文件

从 [templates/](templates/) 复制并替换占位符：

| 文件 | 用途 |
|------|------|
| `templates/Dockerfile` | 多阶段构建模板 |
| `templates/docker-compose.prod.yml` | 生产编排（`image:` 无 `build:`） |
| `templates/deploy-local-docker.js` | 一键部署脚本 |
| `templates/remote-exec.js` | 远程命令辅助 |
| `templates/maintenance-doc.md` | 维护文档模板 |

**Dockerfile 注意：**
- 必须 `--platform linux/amd64` 构建
- 确保 `public/` 目录存在（Next.js 项目）
- 容器内监听 `0.0.0.0`，设置 `HOSTNAME=0.0.0.0` 和 `PORT`
- shell 脚本用 LF，上传后 `sed -i 's/\r$//'`

**依赖：** 部署脚本需要 `ssh2`（`npm install ssh2` 或放入项目 devDependencies）。

### 步骤 4：执行部署

```powershell
# Windows：先打开 Docker Desktop
cd <项目根目录>
node scripts/deploy-local-docker.js
```

脚本流程：等待 Docker → pull 基础镜像 → build → save tar → SFTP 上传 → 备份持久化数据 → docker load → compose up → curl 健康检查。

环境变量覆盖默认值：

```powershell
$env:DEPLOY_HOST="x.x.x.x"
$env:DEPLOY_USER="root"
$env:DEPLOY_PASS="password"
$env:DEPLOY_DIR="/opt/my-app"
$env:APP_PORT="3000"
node scripts/deploy-local-docker.js
```

### 步骤 5：验证

```bash
# 服务器内网（必须 200/307）
curl -sI http://127.0.0.1:PORT/
docker ps --filter name=CONTAINER_NAME
docker logs CONTAINER_NAME --tail 30

# 外网（需安全组放行）
curl -sI http://DEPLOY_HOST:PORT/
```

内网通、外网不通 → **安全组未放行应用端口**，不是应用问题。

### 步骤 6：写维护文档

部署完成后，按 [templates/maintenance-doc.md](templates/maintenance-doc.md) 写入项目 `docs/云服务器部署维护记录.md`，包含凭据、端口、脚本命令、持久化目录、常见问题。

## 持久化数据

更新部署时**必须备份并恢复**，不可被新镜像覆盖：

- `.env` / 环境变量文件
- 数据库目录（SQLite 等）
- uploads / videos / data 等用户数据

一键脚本标准做法：部署前复制到 `$DEPLOY_DIR.bak/`，解压后还原。

## 常见问题速查

| 现象 | 处理 |
|------|------|
| `docker: command not found`（服务器） | 脚本自动装 Docker；或手动 `curl -fsSL https://get.docker.com \| sh` |
| Docker Hub 拉镜像 EOF/超时 | 重试 3 次；配置镜像加速 |
| `public: not found`（构建） | 创建 `public/.gitkeep` |
| `set: pipefail: invalid option` | shell 脚本 CRLF → 转 LF |
| 外网超时、内网 200 | 安全组放行 TCP 端口 |
| Windows node_modules 上 Linux | 改用 Docker 或服务器端 npm ci |

## 参考案例

粉丝福利项目完整实现：`D:\model\粉丝福利`
- `scripts/deploy-local-docker.js`
- `docs/云服务器部署维护记录.md`

详细策略与模板说明见 [reference.md](reference.md)。
