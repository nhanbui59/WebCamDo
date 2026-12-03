# Cầm Đồ Thảo Ty — Hệ Thống Website & Quản Lý Cầm Đồ (POS/ERP)

Hệ thống website khách hàng kết hợp phần mềm quản lý quầy cầm đồ cho **Cầm Đồ Thảo Ty** (`446 Bà Hạt, Diên Hồng, Hồ Chí Minh` — Hotline/Zalo: `0788 313 579`), xây dựng trên **Next.js 15**, **NestJS 11** và **TypeScript**.

Hệ thống chạy độc lập bằng **Node.js 22**, **không cần cài đặt thêm PostgreSQL hay Redis**. Dữ liệu được lưu trữ bền vững tại `apps/api/.data/store.json` với mã hóa **AES-256-GCM** cho thông tin cá nhân của khách hàng.

---

## 1. Cấu trúc mã nguồn

```text
cam-do-thao-ty-source/
├── apps/
│   ├── web-portal/           # Website khách hàng (Trang chủ, Định giá, Thanh lý, Tra cứu HĐ, Bảo mật)
│   ├── web-pos/              # Cổng quản lý POS nội bộ (Hàng đợi Lead, Lập HĐ, Kho két, Sổ cái, Sổ ANTT)
│   └── api/                  # Core API (HTTP Server + Background Worker xử lý quá hạn/giữ chỗ)
├── packages/
│   ├── contracts/            # Thông tin thương hiệu, hằng số liên hệ, kiểu dữ liệu dùng chung
│   ├── financial-engine/     # Lõi tính toán tiền tệ nguyên đồng (BigInt VNĐ), lãi/phí & VietQR EMVCo
│   ├── ui/                   # Token giao diện, định dạng tiền tệ & tạo mã QR SVG nội bộ
│   └── config/               # Cấu hình TypeScript dùng chung
├── docker/                   # Dockerfile production cho API, Worker, Web Portal & Web POS
├── scripts/
│   ├── setup-env.mjs         # Tạo nhanh file .env kèm bộ khóa mã hóa 256-bit ngẫu nhiên
│   ├── dev.mjs               # Chạy môi trường phát triển đa nền tảng (Windows / macOS / Linux)
│   └── start.mjs             # Chạy bản Production đã build đa nền tảng
├── docker-compose.yml        # Cấu hình chạy toàn bộ hệ thống bằng Docker
├── .env.example              # Mẫu biến môi trường đầy đủ chú thích
└── package.json
```

---

## 2. Yêu cầu hệ thống

- **Node.js** từ `22.6` trở lên (khuyến nghị **Node.js 22 LTS**).
- **pnpm** (bật sẵn đi kèm Node bằng lệnh `corepack enable`).
- *(Tùy chọn)* **Docker** + **Docker Compose** nếu triển khai bằng container.

Kiểm tra nhanh trong terminal:

```bash
node -v
corepack enable
pnpm -v
```

---

## 3. Cách 1: Chạy nhanh trên máy cá nhân (Dev — Windows / macOS / Linux)

Phù hợp để mở xem ngay hoặc chỉnh sửa giao diện. Không cần tạo file `.env`.

```bash
pnpm install
pnpm dev
```

Sau khi khởi động xong, mở trình duyệt tại:

| Phân hệ | Đường dẫn mặc định |
| --- | --- |
| Website Khách Hàng | http://localhost:3000 |
| Quản Lý POS Nội Bộ | http://localhost:3001/login |
| Kiểm tra Core API | http://localhost:4000/api/v1/health |

### Tài khoản đăng nhập POS mặc định (chế độ `dev`)

Mật khẩu mặc định khi chạy `pnpm dev` (khi chưa cấu hình `.env`) là: `CamDo446@2026`

| Mã nhân sự | Vai trò | Phạm vi quyền hạn |
| --- | --- | --- |
| `AD-446-001` | Quản trị viên (`SUPER_ADMIN`) | Toàn bộ chức năng POS, kho két, kế toán & sổ ANTT |
| `KT-446-005` | Kế toán (`HO_ACCOUNTANT`) | Sổ cái kép, đối soát & báo cáo tuân thủ |
| `NV-446-042` | Quản lý cửa hàng (`BRANCH_MANAGER`) | Lead, lập HĐ, tất toán, kho két & báo cáo |
| `NV-446-031` | Thủ kho (`CENTRAL_VAULT_KEEPER`) | Quản lý kho két sắt & tem niêm phong |
| `NV-446-024` | Thẩm định viên (`APPRAISER`) | Tiếp nhận Lead & thẩm định tài sản |
| `NV-446-018` | Giao dịch viên (`TELLER`) | Quầy giao dịch, tiếp nhận Lead & lập HĐ |

---

## 4. Cách 2: Chạy bản Production (Node.js trực tiếp)

Dành cho triển khai thực tế trên máy chủ (VPS Linux, Windows Server hoặc chạy kiểm tra bản tối ưu):

```bash
# Bước 1: Cài đặt thư viện
pnpm install

# Bước 2: Tự động sinh file .env với khóa mã hóa 256-bit và mật khẩu quản trị mạnh
pnpm setup

# Bước 3: Biên dịch toàn bộ hệ thống bản Production
pnpm build

# Bước 4: Khởi chạy Core API, Worker, Web Khách Hàng và Web POS
pnpm start
```

> **Lưu ý:** Sau khi chạy `pnpm setup`, màn hình sẽ in ra **mật khẩu khởi tạo ngẫu nhiên** cho tài khoản quản trị `AD-446-001` (cũng được lưu trong dòng `POS_STAFF_DEFAULT_PASSWORD` của file `.env`). Hãy đăng nhập vào POS và đổi mật khẩu cá nhân ngay.

---

## 5. Cách 3: Triển khai bằng Docker Compose

```bash
# Bước 1: Sinh file .env bảo mật (nếu chưa có)
node scripts/setup-env.mjs

# Bước 2: Build và khởi chạy nền toàn bộ 4 container (api, worker, web-portal, web-pos)
docker compose up -d --build

# Xem trạng thái & log
docker compose ps
docker compose logs -f
```

Mặc định Docker mở cổng:
- Website Khách Hàng: `http://localhost:3000` (đổi bằng biến `WEB_PORTAL_PORT` trong `.env`)
- Quản Lý POS: `http://localhost:3001` (đổi bằng biến `WEB_POS_PORT` trong `.env`)

Dừng hệ thống:

```bash
docker compose down
```

---

## 6. Cấu hình khi chạy trên tên miền chính thức (HTTPS)

Khi trỏ tên miền thật qua Reverse Proxy (Nginx / Caddy / Cloudflare Tunnel), hãy chỉnh các dòng sau trong file `.env` trước khi `pnpm build`:

```env
NEXT_PUBLIC_SITE_URL=https://tenmiencuaban.vn
NEXT_PUBLIC_PORTAL_URL=https://tenmiencuaban.vn
CORS_ALLOWED_ORIGINS=https://tenmiencuaban.vn,https://www.tenmiencuaban.vn,https://pos.tenmiencuaban.vn

# Bắt buộc bật chuẩn bảo mật cookie khi chạy sau HTTPS Reverse Proxy:
TRUST_REVERSE_PROXY_HEADERS=true
ALLOW_INSECURE_HTTP_COOKIE=false
```

### Khởi tạo dữ liệu trống hoàn toàn khi bàn giao vận hành thật

Mặc định lần chạy đầu tiên sẽ tạo sẵn một vài hợp đồng và sản phẩm thanh lý mẫu để dễ trải nghiệm. Nếu muốn khởi tạo mới hoàn toàn không có dữ liệu mẫu:

1. Đặt `CAMDO446_EMPTY_PROD_STORE=true` trong file `.env`.
2. Xóa file `apps/api/.data/store.json` (nếu đã từng chạy thử trước đó).
3. Khởi động lại hệ thống.

### Bật tính năng mã VietQR chuyển khoản (tùy chọn)

Tính năng VietQR đang tắt mặc định (`VIETQR_PAYMENTS_ENABLED=false`). Khi muốn kích hoạt:

```env
VIETQR_PAYMENTS_ENABLED=true
VIETQR_BANK_BIN=970422
VIETQR_ACCOUNT_NO=0123456789
VIETQR_ACCOUNT_NAME=CAM DO THAO TY
```

---

## 7. Gắn mã chạy quảng cáo đa nền tảng (Google Ads / GTM / Meta / TikTok / Zalo)

Website Khách Hàng đã tích hợp sẵn bộ đo lường chuyển đổi đa nền tảng theo chuẩn bảo mật:
- **Mở CSP tự động theo nền tảng**: chỉ cho phép đúng tên miền HTTPS chính thức của nền tảng bạn điền mã trong `.env` (khi bỏ trống, CSP giữ khóa chặt `'self'`).
- **Chống XSS & cô lập POS**: mọi mã ID được kiểm tra bằng regex nghiêm ngặt trước khi nạp; **không bao giờ** gắn mã quảng cáo lên cổng quản lý POS nội bộ.
- **Bảo mật dữ liệu cá nhân (NĐ 13/2023)**: chỉ gửi sự kiện ẩn danh (`asset_category`, `appraisal_mode`, `value`, `utm_*`), **tuyệt đối không gửi SĐT, họ tên hay CCCD** ra pixel bên thứ ba.
- **Tự động lưu nguồn quảng cáo về POS**: khi khách bấm link có `?utm_source=...&utm_campaign=...` hoặc `gclid`/`fbclid`/`ttclid`/`zclid`, hệ thống tự ghi kèm `[Nguồn Ads: ...]` vào ghi chú Lead trên POS.

### Cách bật quảng cáo (chỉ cần điền `.env`, không phải sửa code)

Mở file `.env` và điền mã nền tảng bạn sử dụng (khuyên dùng **Google Tag Manager** để quản lý tập trung):

```env
# Khuyên dùng: 1 mã GTM quản lý tất cả thẻ Google Ads / GA4 / Facebook / TikTok / Zalo
NEXT_PUBLIC_GTM_ID=GTM-XXXXXXXX

# Hoặc gắn trực tiếp từng nền tảng:
NEXT_PUBLIC_GA4_ID=G-XXXXXXXXXX
NEXT_PUBLIC_GOOGLE_ADS_ID=AW-XXXXXXXXXX
NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL=nhãn_chuyển_đổi_form_sdt
NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL=nhãn_chuyển_đổi_gọi_hotline
NEXT_PUBLIC_GOOGLE_ADS_ZALO_LABEL=nhãn_chuyển_đổi_chat_zalo
NEXT_PUBLIC_META_PIXEL_ID=123456789012345
NEXT_PUBLIC_TIKTOK_PIXEL_ID=CXXXXXXXXXXXXXXXXX
NEXT_PUBLIC_ZALO_PIXEL_ID=ma_zalo_pixel
```

Sau khi điền xong, chạy lại `pnpm build && pnpm start` (hoặc `docker compose up -d --build`).

### Danh sách sự kiện chuyển đổi được tự động bắn vào `dataLayer` / Pixel

| Hành động khách hàng | Tên sự kiện (`dataLayer` / GA4) | Meta Pixel | TikTok Pixel |
| --- | --- | --- | --- |
| Gửi form SĐT nhận báo giá thành công | `generate_lead` (+ Google Ads `LEAD_LABEL`) | `Lead` | `SubmitForm` |
| Bấm nút Gọi Hotline (`0788 313 579`) | `click_hotline` (+ Google Ads `CALL_LABEL`) | `Contact` | `Contact` |
| Bấm nút Chat Zalo (`zalo.me/...`) | `click_zalo` (+ Google Ads `ZALO_LABEL`) | `Contact` | `Contact` |
| Đặt giữ chỗ hàng thanh lý 15 phút | `reserve_liquidation` | `Lead` | `SubmitForm` |

---

## 8. Tùy chỉnh thông tin cửa hàng

Tên cửa hàng, địa chỉ, số điện thoại Hotline và link Zalo được quản lý tập trung tại:
- `packages/contracts/src/brand/brand-constants.ts`

Sau khi chỉnh sửa, chạy lại `pnpm build` (hoặc `docker compose up -d --build`) để áp dụng trên toàn bộ Website và POS.

---

## 9. Sao lưu dữ liệu & kiểm tra mã nguồn

- **Sao lưu dữ liệu vận hành**: Hãy sao lưu định kỳ cả 2 thành phần:
  1. Thư mục `apps/api/.data/` (chứa file dữ liệu `store.json`)
  2. File `.env` (chứa khóa mã hóa `PII_AES_ENCRYPTION_KEY` và `PII_BLIND_INDEX_HMAC_KEY` — **mất khóa sẽ không giải mã được dữ liệu đã lưu**).
- **Kiểm tra kiểu dữ liệu (TypeScript)**:
  ```bash
  pnpm typecheck
  ```
- **Kiểm tra công thức tính lãi/phí lõi tài chính**:
  ```bash
  pnpm test:finance
  ```
