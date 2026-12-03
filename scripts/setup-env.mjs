#!/usr/bin/env node
/**
 * Tạo nhanh file `.env` với đầy đủ khóa mã hóa 256-bit và mật khẩu quản trị mạnh.
 * Sử dụng: `pnpm setup` (thêm `--force` nếu muốn tạo lại file `.env` mới).
 */

import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ENV_PATH = resolve(ROOT, '.env');
const force = process.argv.includes('--force');

if (existsSync(ENV_PATH) && !force) {
  console.log('[setup] File .env đã tồn tại. Dùng `pnpm setup -- --force` nếu muốn tạo mới.');
  process.exit(0);
}

const hex32 = () => randomBytes(32).toString('hex');
const randomStaffPassword = `ThaoTy!${randomBytes(6).toString('hex')}#26`;

const content = `# ==============================================================================
# CẦM ĐỒ THẢO TY — CẤU HÌNH MÔI TRƯỜNG (ĐƯỢC TẠO TỰ ĐỘNG)
# Lưu giữ file này cẩn thận, KHÔNG chia sẻ hoặc đẩy lên kho mã nguồn công khai.
# ==============================================================================

NODE_ENV=production
TZ=Asia/Ho_Chi_Minh

# --- Cổng dịch vụ ---
API_BIND_HOST=127.0.0.1
API_HTTP_PORT=4000
WEB_PORTAL_PORT=3000
WEB_POS_PORT=3001

# --- Địa chỉ tên miền (đổi theo tên miền thật khi triển khai chính thức) ---
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_PORTAL_URL=http://localhost:3000
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000,http://127.0.0.1:3001

# --- Kết nối nội bộ từ Web Portal & Web POS sang Core API ---
INTERNAL_API_ORIGIN=http://127.0.0.1:4000
INTERNAL_API_URL=http://127.0.0.1:4000/api/v1

# --- Khóa bảo mật 256-bit ---
JWT_STAFF_SECRET=${hex32()}
INTERNAL_PROXY_SECRET=${hex32()}
PII_AES_ENCRYPTION_KEY=${hex32()}
PII_BLIND_INDEX_HMAC_KEY=${hex32()}
VIETQR_WEBHOOK_SECRET=${hex32()}

# --- Mật khẩu khởi tạo cho tài khoản nhân sự POS ---
POS_STAFF_DEFAULT_PASSWORD=${randomStaffPassword}

# --- Cookie & Reverse Proxy ---
# Đổi TRUST_REVERSE_PROXY_HEADERS=true và ALLOW_INSECURE_HTTP_COOKIE=false khi chạy HTTPS chính thức
TRUST_REVERSE_PROXY_HEADERS=false
ALLOW_INSECURE_HTTP_COOKIE=true

# --- Khởi tạo dữ liệu ---
# Đổi thành true nếu muốn chạy dữ liệu trống hoàn toàn (không kèm hợp đồng/hàng thanh lý mẫu)
CAMDO446_EMPTY_PROD_STORE=false

# --- Thanh toán VietQR tự động (tắt mặc định) ---
VIETQR_PAYMENTS_ENABLED=false
`;

writeFileSync(ENV_PATH, content, { encoding: 'utf8', mode: 0o600 });

console.log('');
console.log('======================================================================');
console.log('  ĐÃ TẠO FILE .env THÀNH CÔNG');
console.log('======================================================================');
console.log(`  Đường dẫn      : ${ENV_PATH}`);
console.log('  Tài khoản POS  : AD-446-001 (Quản Lý Thảo Ty)');
console.log(`  Mật khẩu đầu   : ${randomStaffPassword}`);
console.log('  (Hãy đổi mật khẩu ngay sau khi đăng nhập lần đầu vào POS)');
console.log('======================================================================');
console.log('');
