#!/usr/bin/env node
/**
 * Khởi chạy môi trường phát triển đa nền tảng (Windows / macOS / Linux):
 * tự động build các gói dùng chung nếu chưa có, rồi bật đồng thời API (:4000),
 * Web Khách Hàng (:3000) và Web POS (:3001).
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PNPM = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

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

const fileEnv = loadEnvFile(resolve(ROOT, '.env'));
const sharedEnv = {
  ...fileEnv,
  ...process.env,
  NODE_ENV: 'development',
  TZ: fileEnv.TZ || process.env.TZ || 'Asia/Ho_Chi_Minh',
  ALLOW_INSECURE_DEV_SECRETS: 'true',
  ALLOW_INSECURE_HTTP_COOKIE: 'true',
  API_BIND_HOST: fileEnv.API_BIND_HOST || '127.0.0.1',
  API_HTTP_PORT: fileEnv.API_HTTP_PORT || '4000',
  INTERNAL_API_ORIGIN: fileEnv.INTERNAL_API_ORIGIN || 'http://127.0.0.1:4000',
  INTERNAL_API_URL: fileEnv.INTERNAL_API_URL || 'http://127.0.0.1:4000/api/v1',
  NEXT_PUBLIC_SITE_URL: fileEnv.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
  NEXT_PUBLIC_PORTAL_URL: fileEnv.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3000',
  CORS_ALLOWED_ORIGINS:
    fileEnv.CORS_ALLOWED_ORIGINS ||
    'http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001',
};

// Bảo đảm các gói nội bộ đã được biên dịch trước khi bật NestJS/Next.js
if (
  !existsSync(resolve(ROOT, 'packages/financial-engine/dist/index.js')) ||
  !existsSync(resolve(ROOT, 'packages/contracts/dist/index.js'))
) {
  console.log('[dev] Đang biên dịch các gói lõi dùng chung (@webcamdo/financial-engine, @webcamdo/contracts)...');
  const buildRes = spawnSync(
    PNPM,
    ['turbo', 'run', 'build', '--filter=@webcamdo/financial-engine', '--filter=@webcamdo/contracts'],
    { cwd: ROOT, env: sharedEnv, stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (buildRes.status !== 0) {
    process.exit(buildRes.status ?? 1);
  }
}

console.log('');
console.log('======================================================================');
console.log('  CẦM ĐỒ THẢO TY — ĐANG KHỞI CHẠY MÔI TRƯỜNG PHÁT TRIỂN (DEV)');
console.log('  - Core API       : http://localhost:4000/api/v1/health');
console.log('  - Web Khách Hàng : http://localhost:3000');
console.log('  - Quản Lý POS    : http://localhost:3001/login');
console.log('======================================================================');
console.log('');

const services = [
  { name: 'api', args: ['--filter', '@webcamdo/api', 'dev'] },
  { name: 'portal', args: ['--filter', '@webcamdo/web-portal', 'dev'] },
  { name: 'pos', args: ['--filter', '@webcamdo/web-pos', 'dev'] },
];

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

for (const svc of services) {
  const child = spawn(PNPM, svc.args, {
    cwd: ROOT,
    env: sharedEnv,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code && code !== 0) {
      console.error(`[dev] Dịch vụ ${svc.name} dừng với mã lỗi ${code}.`);
      shutdown('SIGTERM');
      process.exit(code);
    }
  });
  children.push(child);
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
  process.exit(0);
});
