# deploy-to-cloud-server

将本地项目部署到 Linux 云服务器的 Agent Skill。

## 内容

| 文件 | 说明 |
|------|------|
| [SKILL.md](deploy-to-cloud-server/SKILL.md) | Agent 主指令（触发后读取） |
| [reference.md](deploy-to-cloud-server/reference.md) | 策略选择、踩坑、运维参考 |
| [templates/](deploy-to-cloud-server/templates/) | 可复制的 Dockerfile、compose、部署脚本模板 |

```

## 使用方式

对 Agent 说：

- 「把这个项目部署到云服务器」
- 「参考 deploy-to-cloud-server skill 部署」
- 「上传 Docker 镜像到 118.x.x.x」

Agent 会读取 SKILL.md，按流程：探测服务器 → 准备 Dockerfile/脚本 → 本机构建上传 → 写维护文档。

## 参考案例

`D:\model\粉丝福利` 是此 skill 的首个完整落地项目：

- `scripts/deploy-local-docker.js`
- `docker-compose.prod.yml`
- `docs/云服务器部署维护记录.md`

## 核心流程（摘要）

```
本机 Docker Desktop
  → docker build --platform linux/amd64
  → docker save → .tar
  → SSH/SFTP 上传
  → 服务器 docker load + docker compose up -d
  → 安全组放行 + 写维护文档
```

**不要**在低内存服务器上构建；**不要**上传 Windows 的 node_modules 到 Linux。
