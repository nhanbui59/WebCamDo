import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ShieldCheck,
  Lock,
  FileCheck2,
  UserCheck,
  PhoneCall,
  ArrowLeft,
} from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';

const PAGE_TITLE = 'Chính Sách Bảo Mật Dữ Liệu Cá Nhân (NĐ 13/2023)';
const PAGE_DESC = `Chính sách bảo vệ dữ liệu cá nhân của ${BRAND_446.brandName} theo Nghị định 13/2023/NĐ-CP: mã hóa AES-256-GCM, tạo mã VietQR nội bộ không qua bên thứ ba và bảo đảm quyền chủ thể dữ liệu.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESC,
  alternates: {
    canonical: '/chinh-sach-bao-mat',
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: '/chinh-sach-bao-mat',
    siteName: BRAND_446.brandName,
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: [
      {
        url: '/images/vault-seal.jpg',
        width: 1040,
        height: 780,
        alt: `Chính sách bảo mật dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP tại ${BRAND_446.brandName}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: ['/images/vault-seal.jpg'],
  },
};

export default function PrivacyPolicyPage() {
  return (
    <main className="bg-[var(--bank-canvas)]">
      {/* Compact Legal Header */}
      <section className="bank-hero py-10 sm:py-12 lg:py-14">
        <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2.5 text-sm font-bold text-[#FFE082]">
            <span className="h-[18px] w-[3px] shrink-0 rounded-full bg-[#FFE082]" aria-hidden="true" />
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFE082]" />
            <span>Tuân thủ Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân</span>
          </div>
          <h1 className="mt-3 text-balance text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white sm:text-[34px]">
            Chính sách bảo mật &amp; Bảo vệ dữ liệu cá nhân
          </h1>
          <p className="mt-2.5 max-w-3xl text-base leading-[1.6] text-[#F3ECE0]">
            {BRAND_446.legalEntity} ({BRAND_446.brandName}) cam kết thu thập tối thiểu, xử lý đúng
            mục đích và áp dụng các biện pháp kỹ thuật bảo vệ thông tin khách hàng theo quy định pháp
            luật Việt Nam.
          </p>
        </div>
      </section>

      <section className="py-10 sm:py-14">
        <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
          {/* 1. Đơn vị kiểm soát dữ liệu */}
          <article className="bank-card p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <span className="bank-tint-sq" aria-hidden="true">
                <FileCheck2 className="h-5 w-5" />
              </span>
              <h2 className="text-[20px] font-extrabold text-[var(--bank-navy-ink)]">
                1. Đơn vị kiểm soát và xử lý dữ liệu cá nhân
              </h2>
            </div>
            <ul className="mt-4 space-y-2 text-[15px] leading-relaxed text-[#334155]">
              <li>
                <strong>Đơn vị vận hành:</strong> {BRAND_446.legalEntity} ({BRAND_446.brandName})
              </li>
              <li>
                <strong>Trụ sở chính:</strong> {BRAND_446.headquartersAddress}
              </li>
              <li>
                <strong>Phạm vi phục vụ:</strong> {BRAND_446.serviceAreaSummary}
              </li>
              <li className="tabular-nums">
                <strong>Tổng đài tiếp nhận yêu cầu về dữ liệu cá nhân:</strong>{' '}
                <a
                  href={BRAND_446.hotlineTelHref}
                  className="bank-focus inline-flex min-h-[44px] items-center font-bold text-[var(--bank-navy)] underline underline-offset-2 hover:text-[var(--bank-cobalt)]"
                >
                  {BRAND_446.hotlinePrimary}
                </a>
              </li>
            </ul>
          </article>

          {/* 2. Phạm vi & mục đích xử lý */}
          <article className="bank-card p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <span className="bank-tint-sq is-gold" aria-hidden="true">
                <UserCheck className="h-5 w-5" />
              </span>
              <h2 className="text-[20px] font-extrabold text-[var(--bank-navy-ink)]">
                2. Loại dữ liệu thu thập &amp; Mục đích sử dụng
              </h2>
            </div>
            <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-[#334155]">
              <p>
                <strong>Khi đăng ký tư vấn định giá hoặc giữ chỗ hàng thanh lý trực tuyến:</strong>{' '}
                Hệ thống chỉ thu thập <em>Số điện thoại liên hệ</em>, <em>Quý danh xưng hô</em> (nếu
                Quý khách cung cấp) và <em>dòng tài sản cần tư vấn</em> để chuyên viên gọi điện hoặc
                nhắn Zalo báo hạn mức trong 3 phút và xác nhận lịch hẹn xem sản phẩm trong 15 phút.
              </p>
              <p>
                <strong>Khi ký hợp đồng cầm cố trực tiếp tại phòng giao dịch:</strong> Thông tin định
                danh CCCD gắn chip, địa chỉ liên hệ và đặc điểm tài sản được lập thành hồ sơ theo quy
                định của Bộ luật Dân sự 2015 và Nghị định 96/2016/NĐ-CP về điều kiện an ninh, trật tự.
              </p>
            </div>
          </article>

          {/* 3. Biện pháp kỹ thuật bảo vệ */}
          <article className="bank-card p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <span className="bank-tint-sq is-red" aria-hidden="true">
                <Lock className="h-5 w-5" />
              </span>
              <h2 className="text-[20px] font-extrabold text-[var(--bank-navy-ink)]">
                3. Biện pháp mã hóa &amp; Bảo vệ quyền riêng tư
              </h2>
            </div>
            <ul className="mt-4 list-disc space-y-2.5 pl-5 text-[15px] leading-relaxed text-[#334155]">
              <li>
                <strong>Mã hóa dữ liệu lưu trữ (AES-256-GCM):</strong> Số điện thoại và địa chỉ liên
                hệ của khách hàng được mã hóa đối xứng chuẩn <strong>AES-256-GCM</strong> kèm chỉ mục
                băm một chiều <strong>HMAC-SHA256</strong> khi lưu trữ trên máy chủ dữ liệu.
              </li>
              <li>
                <strong>Che khuyết thông tin khi tra cứu công khai:</strong> Tại trang{' '}
                <Link href="/tra-cuu" className="font-bold text-[var(--bank-navy)] underline">
                  Tra cứu hợp đồng
                </Link>
                , hệ thống yêu cầu xác thực 2 yếu tố (Mã hợp đồng + 4 số cuối điện thoại) và tự động
                ẩn danh một phần họ tên, biển số xe, số khung/IMEI; không bao giờ trả về số CCCD hay
                địa chỉ trên giao diện công khai.
              </li>
              <li>
                <strong>Tạo mã Napas VietQR nội bộ (không gửi sang bên thứ ba):</strong> Chuỗi thanh
                toán EMVCo Napas 24/7 được dựng trực tiếp thành hình ảnh vector SVG ngay trên trình
                duyệt của Quý khách, không truyền mã hợp đồng hay số tiền thanh toán ra máy chủ tạo
                ảnh QR bên ngoài.
              </li>
              <li>
                <strong>Không chia sẻ thương mại:</strong> {BRAND_446.brandName} tuyệt đối không mua
                bán, trao đổi hay chuyển giao dữ liệu cá nhân của khách hàng cho bên thứ ba phục vụ
                quảng cáo; chỉ cung cấp thông tin khi có yêu cầu bằng văn bản hợp pháp của cơ quan
                nhà nước có thẩm quyền.
              </li>
            </ul>
          </article>

          {/* 4. Quyền của chủ thể dữ liệu */}
          <article className="bank-card p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <span className="bank-tint-sq" aria-hidden="true">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="text-[20px] font-extrabold text-[var(--bank-navy-ink)]">
                4. Quyền của Quý khách theo Điều 9 Nghị định 13/2023/NĐ-CP
              </h2>
            </div>
            <p className="mt-3.5 text-[15px] leading-relaxed text-[#334155]">
              Quý khách có đầy đủ quyền được biết, quyền đồng ý hoặc rút lại sự đồng ý đối với các yêu
              cầu tư vấn chưa phát sinh hợp đồng, quyền xem, chỉnh sửa hoặc yêu cầu xóa thông tin liên
              hệ đăng ký trực tuyến. Mọi yêu cầu được tiếp nhận và phản hồi qua Hotline chính thức hoặc
              trực tiếp tại {BRAND_446.brandName} — {BRAND_446.headquartersAddress}.
            </p>

            <div className="mt-6 flex flex-col items-stretch gap-3 border-t border-[var(--bank-line)] pt-5 sm:flex-row sm:items-center sm:justify-between">
              <Link
                href="/"
                className="bank-btn bank-btn-ghost bank-focus"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Về trang chủ {BRAND_446.brandName}</span>
              </Link>

              <a
                href={BRAND_446.hotlineTelHref}
                className="bank-btn bank-btn-primary bank-focus vnd-num"
              >
                <PhoneCall className="h-4 w-4 shrink-0" />
                <span>Liên hệ bảo mật: {BRAND_446.hotlinePrimary}</span>
              </a>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
