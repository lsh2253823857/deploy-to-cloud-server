# {{PROJECT_NAME}} · 云服务器部署与维护记录

> **给 Agent / 维护者的阅读指引**：更新代码后执行一键部署脚本，无需在服务器上重新构建。

**首次部署日期**：{{DATE}}  
**文档更新日期**：{{DATE}}

---

## 零、Agent 维护清单

```
[ ] 1. 确认本机 Docker Desktop 已启动
[ ] 2. 在项目根目录执行 node scripts/deploy-local-docker.js
[ ] 3. 等待构建 + 上传 + docker load（约 5～10 分钟）
[ ] 4. SSH 验证 curl http://127.0.0.1:{{APP_PORT}}{{HEALTH_PATH}} 返回 200/307
[ ] 5. 浏览器访问 http://{{DEPLOY_HOST}}:{{APP_PORT}}{{HEALTH_PATH}}
[ ] 6. 外网不通时检查安全组是否放行 {{APP_PORT}}
```

---

## 一、服务器与访问信息

| 项目 | 值 |
|------|-----|
| 云服务商 | {{CLOUD_PROVIDER}} |
| 公网地址 | `{{DEPLOY_HOST}}` |
| SSH 端口 | `22` |
| SSH 用户名 | `{{DEPLOY_USER}}` |
| SSH 密码 | `{{DEPLOY_PASS}}` |
| 应用端口 | `{{APP_PORT}}` |
| 访问地址 | http://{{DEPLOY_HOST}}:{{APP_PORT}}/ |

---

## 二、部署架构

本机构建镜像 → 上传 → 服务器 docker load（不在服务器 build）。

| 项目 | 值 |
|------|-----|
| 镜像名 | `{{APP_IMAGE}}:deploy` |
| 容器名 | `{{APP_CONTAINER}}` |
| 宿主机目录 | `{{DEPLOY_DIR}}` |
| 编排文件 | `{{DEPLOY_DIR}}/docker-compose.yml` |

---

## 三、一键部署

```powershell
cd {{PROJECT_ROOT}}
node scripts/deploy-local-docker.js
```

---

## 四、日常运维

```bash
ssh {{DEPLOY_USER}}@{{DEPLOY_HOST}}

docker ps --filter name={{APP_CONTAINER}}
docker logs {{APP_CONTAINER}} --tail 50
docker restart {{APP_CONTAINER}}

# 改 .env 后
vi {{DEPLOY_DIR}}/{{ENV_PATH}}
docker restart {{APP_CONTAINER}}
```

---

## 五、持久化数据（更新时不要删除）

| 宿主机路径 | 用途 |
|------------|------|
| {{DEPLOY_DIR}}/{{ENV_PATH}} | 环境变量 |
| {{DEPLOY_DIR}}/{{DATA_PATH}} | 数据库/用户数据 |

---

## 六、安全组

放行：**22**（SSH）、**{{APP_PORT}}**（应用）

---

## 七、常见问题

| 现象 | 处理 |
|------|------|
| Docker 未就绪 | 打开 Docker Desktop |
| 外网超时、内网正常 | 安全组放行 {{APP_PORT}} |
| API 报错 | 检查 .env，`docker logs {{APP_CONTAINER}}` |

---

## 八、部署历史

| 日期 | 操作 | 结果 |
|------|------|------|
| {{DATE}} | 首次部署 | |
