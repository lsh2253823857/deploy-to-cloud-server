#!/usr/bin/env node
/** 远程执行单条命令: node scripts/remote-exec.js "docker ps" */
const { Client } = require('ssh2');

const SERVER = process.env.DEPLOY_HOST || 'YOUR_SERVER_IP';
const USER = process.env.DEPLOY_USER || 'root';
const PASSWORD = process.env.DEPLOY_PASS || 'YOUR_PASSWORD';
const cmd = process.argv.slice(2).join(' ');

if (!cmd) {
  console.error('Usage: node scripts/remote-exec.js <command>');
  process.exit(1);
}

const conn = new Client();
conn
  .on('ready', () => {
    conn.exec(cmd, (err, stream) => {
      if (err) { console.error(err); process.exit(1); }
      stream.on('close', (code) => process.exit(code || 0));
      stream.on('data', (d) => process.stdout.write(d));
      stream.stderr.on('data', (d) => process.stderr.write(d));
    });
  })
  .on('error', (e) => { console.error(e.message); process.exit(1); })
  .connect({ host: SERVER, port: 22, username: USER, password: PASSWORD, readyTimeout: 20000 });
