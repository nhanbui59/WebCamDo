#!/usr/bin/env node
/**
 * Khởi chạy bản Production đã build đa nền tảng (Windows / macOS / Linux):
 * nạp cấu hình từ `.env`, đồng bộ static/public cho bản standalone Next.js,
 * rồi khởi động Core API, Background EOD Worker, Web Khách Hàng và Web POS.
 */

import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ENV_PATH = resolve(ROOT, '.env');

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const fileEnv = loadEnvFile(ENV_PATH);
const env = {
  ...fileEnv,
  ...process.env,
  NODE_ENV: 'production',
  TZ: fileEnv.TZ || process.env.TZ || 'Asia/Ho_Chi_Minh',
};

const requiredSecrets = [
  'JWT_STAFF_SECRET',
  'INTERNAL_PROXY_SECRET',
  'PII_AES_ENCRYPTION_KEY',
  'PII_BLIND_INDEX_HMAC_KEY',
  'VIETQR_WEBHOOK_SECRET',
  'POS_STAFF_DEFAULT_PASSWORD',
];
const missing = requiredSecrets.filter((k) => !env[k] || env[k].startsWith('replace_with_'));
if (missing.length > 0) {
  console.error('[start] Thiếu cấu hình bảo mật bắt buộc:', missing.join(', '));
  console.error('[start] Hãy chạy `pnpm setup` để tự động tạo file `.env` chuẩn trước khi chạy `pnpm start`.');
  process.exit(1);
}

const apiEntry = resolve(ROOT, 'apps/api/dist/main.http.js');
const workerEntry = resolve(ROOT, 'apps/api/dist/main.worker.js');
const portalServer = resolve(ROOT, 'apps/web-portal/.next/standalone/apps/web-portal/server.js');
const posServer = resolve(ROOT, 'apps/web-pos/.next/standalone/apps/web-pos/server.js');

if (!existsSync(apiEntry) || !existsSync(portalServer) || !existsSync(posServer)) {
  console.error('[start] Chưa thấy bản build production. Hãy chạy `pnpm build` trước rồi mới chạy `pnpm start`.');
  process.exit(1);
}

// Đồng bộ thư mục `.next/static` và `public/` vào bản standalone của Next.js
for (const appName of ['web-portal', 'web-pos']) {
  const appRoot = resolve(ROOT, 'apps', appName);
  const standaloneApp = resolve(appRoot, '.next/standalone/apps', appName);
  const staticSrc = resolve(appRoot, '.next/static');
  const staticDst = resolve(standaloneApp, '.next/static');
  mkdirSync(resolve(standaloneApp, '.next'), { recursive: true });
  rmSync(staticDst, { recursive: true, force: true });
  cpSync(staticSrc, staticDst, { recursive: true });

  const publicSrc = resolve(appRoot, 'public');
  const publicDst = resolve(standaloneApp, 'public');
  if (existsSync(publicSrc)) {
    rmSync(publicDst, { recursive: true, force: true });
    cpSync(publicSrc, publicDst, { recursive: true });
  }
}

const apiHost = env.API_BIND_HOST || '127.0.0.1';
const apiPort = env.API_HTTP_PORT || '4000';
const portalPort = env.WEB_PORTAL_PORT || '3000';
const posPort = env.WEB_POS_PORT || '3001';
const webHost = env.HOSTNAME || '0.0.0.0';

const sharedEnv = {
  ...env,
  API_BIND_HOST: apiHost,
  API_HTTP_PORT: apiPort,
  INTERNAL_API_ORIGIN: env.INTERNAL_API_ORIGIN || `http://127.0.0.1:${apiPort}`,
  INTERNAL_API_URL: env.INTERNAL_API_URL || `http://127.0.0.1:${apiPort}/api/v1`,
};

const children = [];
let shuttingDown = false;

function shutdown(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
}

function launch(name, cwd, args, extraEnv = {}) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...sharedEnv, ...extraEnv },
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code && code !== 0) {
      console.error(`[start] Dịch vụ ${name} thoát bất ngờ (mã ${code}).`);
      shutdown('SIGTERM');
      process.exit(code);
    }
  });
  children.push(child);
  return child;
}

async function waitForHealth(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

console.log('[start] Đang khởi động Core API...');
launch('api', ROOT, [apiEntry]);

const apiReady = await waitForHealth(`http://127.0.0.1:${apiPort}/api/v1/health`, 30_000);
if (!apiReady) {
  console.error('[start] Core API không phản hồi sau 30 giây.');
  shutdown('SIGTERM');
  process.exit(1);
}

launch('worker', ROOT, [workerEntry]);
launch('web-portal', resolve(ROOT, 'apps/web-portal/.next/standalone'), ['apps/web-portal/server.js'], {
  HOSTNAME: webHost,
  PORT: portalPort,
});
launch('web-pos', resolve(ROOT, 'apps/web-pos/.next/standalone'), ['apps/web-pos/server.js'], {
  HOSTNAME: webHost,
  PORT: posPort,
});

console.log('');
console.log('======================================================================');
console.log('  CẦM ĐỒ THẢO TY — HỆ THỐNG PRODUCTION ĐÃ SẴN SÀNG');
console.log(`  - Core API       : http://127.0.0.1:${apiPort}/api/v1/health`);
console.log(`  - Web Khách Hàng : http://localhost:${portalPort}`);
console.log(`  - Quản Lý POS    : http://localhost:${posPort}/login`);
console.log('======================================================================');
console.log('');

process.on('SIGINT', () => {
  shutdown('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
  process.exit(0);
});
