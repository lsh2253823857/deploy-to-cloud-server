#!/usr/bin/env node
/**
 * 本地 Docker 构建 → docker save → 上传云服务器 → docker load 启动
 *
 * 使用前替换以下占位符：
 *   APP_SLUG       - 应用短名，如 my-app（用于 tar 文件名、容器 filter）
 *   IMAGE          - 镜像 tag，如 my-app:deploy
 *   CONTAINER      - 容器名，如 my-app
 *   APP_PORT       - 应用端口，如 3000
 *   REMOTE_DIR     - 服务器目录，如 /opt/my-app
 *   ENV_REL_PATH   - .env 相对路径，如 .env 或 content-studio/.env
 *   PERSIST_DIRS   - 持久化目录，空格分隔，如 "database uploads data"
 *   HEALTH_PATH    - 健康检查路径，如 / 或 /dashboard
 *   BASE_IMAGE     - Dockerfile 基础镜像，如 node:20-slim
 */
const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

// ===== 配置（按项目修改） =====
const APP_SLUG = 'my-app';
const SERVER = process.env.DEPLOY_HOST || 'YOUR_SERVER_IP';
const USER = process.env.DEPLOY_USER || 'root';
const PASSWORD = process.env.DEPLOY_PASS || 'YOUR_PASSWORD';
const REMOTE_DIR = process.env.DEPLOY_DIR || '/opt/my-app';
const IMAGE = process.env.DEPLOY_IMAGE || 'my-app:deploy';
const CONTAINER = process.env.DEPLOY_CONTAINER || 'my-app';
const APP_PORT = process.env.APP_PORT || '3000';
const BASE_IMAGE = process.env.BASE_IMAGE || 'node:20-slim';
const ENV_REL_PATH = process.env.ENV_REL_PATH || '.env';
const PERSIST_DIRS = (process.env.PERSIST_DIRS || 'data').split(/\s+/);
const HEALTH_PATH = process.env.HEALTH_PATH || '/';
// ==============================

const PROJECT_ROOT = path.join(__dirname, '..');
const DOCKER =
  process.env.DOCKER_BIN ||
  (process.platform === 'win32'
    ? 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe'
    : 'docker');

const IMAGE_TAR = path.join(os.tmpdir(), `${APP_SLUG}-image.tar`);
const CONFIG_TAR = path.join(os.tmpdir(), `${APP_SLUG}-config.tar.gz`);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: false, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`);
}

function dockerReady() {
  return spawnSync(DOCKER, ['info'], { stdio: 'ignore' }).status === 0;
}

function waitForDocker(maxSec = 180) {
  if (dockerReady()) return;
  console.log('==> 正在启动 Docker Desktop…');
  if (process.platform === 'win32') {
    const desktopExe = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
    if (fs.existsSync(desktopExe)) {
      spawnSync('cmd', ['/c', 'start', '""', desktopExe], { stdio: 'ignore' });
    }
  }
  for (let i = 0; i < maxSec; i += 3) {
    if (dockerReady()) {
      console.log('==> Docker 已就绪');
      return;
    }
    process.stdout.write('.');
    spawnSync('powershell', ['-Command', 'Start-Sleep -Seconds 3'], { stdio: 'ignore' });
  }
  throw new Error('Docker 未就绪，请先手动打开 Docker Desktop');
}

function pullBaseImage() {
  console.log(`==> 拉取基础镜像 ${BASE_IMAGE}`);
  for (let i = 1; i <= 3; i++) {
    if (spawnSync(DOCKER, ['pull', BASE_IMAGE], { stdio: 'inherit' }).status === 0) return;
    console.warn(`拉取失败，重试 ${i}/3…`);
  }
  throw new Error(`无法拉取 ${BASE_IMAGE}`);
}

function buildImage() {
  pullBaseImage();
  console.log('==> 本地 Docker 构建（linux/amd64）');
  run(DOCKER, ['build', '--platform', 'linux/amd64', '-t', IMAGE, '.'], { cwd: PROJECT_ROOT });
  if (fs.existsSync(IMAGE_TAR)) fs.unlinkSync(IMAGE_TAR);
  run(DOCKER, ['save', '-o', IMAGE_TAR, IMAGE]);
  console.log(`==> 镜像包: ${(fs.statSync(IMAGE_TAR).size / 1024 / 1024).toFixed(1)} MB`);
}

function packConfig() {
  const staging = path.join(os.tmpdir(), `${APP_SLUG}-config-staging`);
  if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });

  fs.copyFileSync(
    path.join(PROJECT_ROOT, 'docker-compose.prod.yml'),
    path.join(staging, 'docker-compose.yml')
  );

  const envSrc = path.join(PROJECT_ROOT, ENV_REL_PATH);
  const envDst = path.join(staging, ENV_REL_PATH);
  if (fs.existsSync(envSrc)) {
    fs.mkdirSync(path.dirname(envDst), { recursive: true });
    fs.copyFileSync(envSrc, envDst);
  } else {
    console.warn(`警告: 未找到 ${ENV_REL_PATH}`);
  }

  for (const sub of PERSIST_DIRS) {
    const dataBase = ENV_REL_PATH.includes('/')
      ? path.join(staging, path.dirname(ENV_REL_PATH))
      : staging;
    fs.mkdirSync(path.join(dataBase, sub), { recursive: true });
  }

  if (fs.existsSync(CONFIG_TAR)) fs.unlinkSync(CONFIG_TAR);
  run('tar', ['-czf', CONFIG_TAR, '-C', staging, '.']);
}

function exec(conn, cmd) {
  return new Promise((resolve, reject) => {
    conn.exec(cmd, (err, stream) => {
      if (err) return reject(err);
      let errOut = '';
      stream
        .on('close', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}: ${errOut}`))))
        .on('data', (d) => process.stdout.write(d));
      stream.stderr.on('data', (d) => { process.stderr.write(d); errOut += d; });
    });
  });
}

function upload(conn, local, remote) {
  return new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => {
      if (err) return reject(err);
      const r = fs.createReadStream(local);
      const w = sftp.createWriteStream(remote);
      w.on('close', resolve).on('error', reject);
      r.on('error', reject).pipe(w);
    });
  });
}

function connect() {
  return new Promise((resolve, reject) => {
    const c = new Client();
    c.on('ready', () => resolve(c)).on('error', reject)
      .connect({ host: SERVER, port: 22, username: USER, password: PASSWORD, readyTimeout: 60000 });
  });
}

async function deployToServer() {
  const conn = await connect();
  const persistList = PERSIST_DIRS.join(' ');
  const envDir = ENV_REL_PATH.includes('/') ? path.dirname(ENV_REL_PATH) : '.';
  try {
    await exec(conn, `mkdir -p ${REMOTE_DIR}`);
    await upload(conn, IMAGE_TAR, `/tmp/${APP_SLUG}-image.tar`);
    await upload(conn, CONFIG_TAR, `/tmp/${APP_SLUG}-config.tar.gz`);

    await exec(conn, `
set -e
APP="${REMOTE_DIR}"
BK="${REMOTE_DIR}.bak"
IMG="/tmp/${APP_SLUG}-image.tar"
CFG="/tmp/${APP_SLUG}-config.tar.gz"

if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq ca-certificates curl
  curl -fsSL https://get.docker.com | sh
  systemctl enable docker && systemctl start docker
fi

mkdir -p "$BK"
ENV_BASE="$APP/${envDir}"
if [ -d "$ENV_BASE" ]; then
  for item in ${persistList} .env; do
    [ -e "$ENV_BASE/$item" ] && cp -a "$ENV_BASE/$item" "$BK/" 2>/dev/null || true
    [ -e "$APP/$item" ] && cp -a "$APP/$item" "$BK/" 2>/dev/null || true
  done
fi

mkdir -p "$APP"
tar -xzf "$CFG" -C "$APP"
for item in ${persistList} .env; do
  [ -e "$BK/$item" ] && mkdir -p "$(dirname "$APP/${envDir}/$item")" && cp -a "$BK/$item" "$APP/${envDir}/$item" 2>/dev/null || true
done

docker load -i "$IMG"
cd "$APP"
docker compose down 2>/dev/null || true
docker compose up -d
sleep 6
docker ps --filter name=${CONTAINER} --format "{{.Names}} {{.Status}}"
curl -s -o /dev/null -w "HTTP %{http_code}\\n" http://127.0.0.1:${APP_PORT}${HEALTH_PATH} || true
`);
    console.log(`\n==> 部署完成: http://${SERVER}:${APP_PORT}${HEALTH_PATH}`);
  } finally {
    conn.end();
  }
}

async function main() {
  waitForDocker();
  buildImage();
  packConfig();
  await deployToServer();
}

main().catch((e) => { console.error('\n部署失败:', e.message); process.exit(1); });
