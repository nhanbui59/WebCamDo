import Link from 'next/link';
import {
  ShieldCheck,
  FileCheck2,
  MapPin,
  PhoneCall,
  Clock,
} from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';
import { formatVnd } from '@webcamdo/ui';
import { BrandShieldLogo } from './BrandShieldLogo';

export function PortalFooter() {
  return (
    <footer className="dark-section-textured pb-28 lg:pb-36">
      {/* Compact Statutory Compliance Strip */}
      <section
        id="bieu-phi-minh-bach"
        aria-labelledby="statutory-disclosure-heading"
        className="border-b border-white/10 bg-white/5"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8 vnd-num">
          <div className="min-w-0">
            <h2
              id="statutory-disclosure-heading"
              className="text-base sm:text-lg font-extrabold text-[#FFE082] tracking-wide"
            >
              Chuẩn mực pháp lý Bộ luật Dân sự 2015 &amp; Nghị định 96/2016/NĐ-CP
            </h2>
            <p className="mt-0.5 text-sm font-medium text-white/85">
              Hợp đồng cầm cố lập thành văn bản có chữ ký tươi, hạch toán minh bạch lãi trong hạn và phí bảo quản kho két.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm font-bold text-white/90 shrink-0">
            <span>
              Lãi BLDS:{' '}
              <strong className="text-[#FFE082]">
                18,25%/năm (~1,5%/tháng • tổng phí 3,5–4,0%/30 ngày)
              </strong>
            </span>
            <span>
              Kỳ hạn: <strong className="text-[#FFE082]">03 – 12 tháng</strong>
            </span>
            <span className="text-[#34D399]">
              Chuộc sớm: <strong>{formatVnd(0)} phí phạt</strong>
            </span>
          </div>
        </div>
      </section>

      {/* 3-Column Corporate Info & Retail Sitemap (always visible, never gated by ScrollReveal) */}
      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 pb-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="[--logo-ink:#FFFFFF] [--logo-sub:#c3a06b] [--logo-accent:#E3C18F]">
              <BrandShieldLogo />
            </div>
            <p className="mt-4 text-base font-bold text-white">
              {BRAND_446.legalEntity}
            </p>
            <ul className="mt-3 space-y-2.5 text-[15px] text-white/80">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#FFE082]" />
                <span>
                  <strong className="text-white">Địa chỉ cửa hàng:</strong>{' '}
                  {BRAND_446.headquartersAddress}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <FileCheck2 className="mt-1 h-4 w-4 shrink-0 text-[#c3a06b]" />
                <span>
                  Hoạt động dịch vụ cầm cố theo Bộ luật Dân sự 2015, Nghị định 96/2016/NĐ-CP về điều kiện ANTT và bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-[#34D399]" />
                <span>
                  {BRAND_446.serviceAreaSummary} • Kho lưu giữ PCCC 2 lớp, tem vỡ ký tươi.
                </span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-sm font-extrabold text-[#FFE082]">
              Dịch vụ &amp; Pháp lý
            </h3>
            <ul className="mt-2.5 space-y-0.5 text-[15px]">
              <li>
                <Link
                  href="/dinh-gia?category=CAR"
                  className="bank-focus inline-flex min-h-[44px] items-center text-white/85 transition-colors hover:text-[#FFE082]"
                >
                  Cầm Xe Ô tô &amp; Vay Cà vẹt Ô tô
                </Link>
              </li>
              <li>
                <Link
                  href="/dinh-gia?category=MOTORBIKE"
                  className="bank-focus inline-flex min-h-[44px] items-center text-white/85 transition-colors hover:text-[#FFE082]"
                >
                  Cầm Xe máy &amp; Xe đang trả góp ngân hàng
                </Link>
              </li>
              <li>
                <Link
                  href="/dinh-gia?category=PHONE"
                  className="bank-focus inline-flex min-h-[44px] items-center text-white/85 transition-colors hover:text-[#FFE082]"
                >
                  Cầm Điện thoại iPhone &amp; Samsung
                </Link>
              </li>
              <li>
                <Link
                  href="/dinh-gia?category=LAPTOP"
                  className="bank-focus inline-flex min-h-[44px] items-center text-white/85 transition-colors hover:text-[#FFE082]"
                >
                  Cầm Laptop, MacBook &amp; Gaming
                </Link>
              </li>
              <li>
                <Link
                  href="/thanh-ly"
                  className="bank-focus inline-flex min-h-[44px] items-center font-semibold text-[#E3C18F] transition-colors hover:text-[#FFE082]"
                >
                  Kho hàng thanh lý chính hãng
                </Link>
              </li>
              <li>
                <Link
                  href="/#he-thong-pgd"
                  className="bank-focus inline-flex min-h-[44px] items-center text-white/85 transition-colors hover:text-[#FFE082]"
                >
                  Địa chỉ 446 Bà Hạt &amp; Hỗ trợ tận nơi SG
                </Link>
              </li>
              <li>
                <Link
                  href="/chinh-sach-bao-mat"
                  className="bank-focus inline-flex min-h-[44px] items-center font-semibold text-[#FFE082] underline underline-offset-4 transition-colors hover:text-white"
                >
                  Chính sách bảo mật (NĐ 13/2023)
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-4">
            <h3 className="text-sm font-extrabold text-[#FFE082]">
              Liên hệ hẹn lịch &amp; Tra cứu hợp đồng
            </h3>
            <div className="mt-3.5 space-y-3 vnd-num">
              <div className="divide-y divide-white/10 border-y border-white/10">
                <div className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-white/75">
                      Hotline &amp; Zalo hẹn thẩm định
                    </span>
                    <span className="font-semibold text-[#34D399] whitespace-nowrap">
                      Gọi lại sau 3 phút
                    </span>
                  </div>
                  <a
                    href={BRAND_446.hotlineTelHref}
                    className="bank-focus mt-0.5 inline-flex min-h-[44px] items-center gap-2 text-xl font-extrabold text-white underline-offset-4 hover:text-[#FFE082] hover:underline whitespace-nowrap"
                  >
                    <PhoneCall className="h-4 w-4 shrink-0 text-[#FF8A80]" />
                    {BRAND_446.hotlinePrimary}
                  </a>
                </div>

                <div className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
                  <span className="text-white/75">Zalo báo giá &amp; gửi ảnh nhanh:</span>
                  <a
                    href={BRAND_446.zaloUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bank-focus inline-flex min-h-[44px] shrink-0 items-center font-extrabold text-[#FFE082] underline-offset-4 hover:underline whitespace-nowrap"
                  >
                    {BRAND_446.hotlinePrimary}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-2 text-sm text-white/75">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#c3a06b]" />
                <span>
                  Mở cửa 08:00 – 21:00 hằng ngày (T2 – CN) • Hỗ trợ thẩm định tận nơi các quận TP.HCM
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <Link
                  href="/tra-cuu"
                  className="bank-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2342B] px-4 py-2.5 text-sm font-bold text-white shadow-[0_4px_12px_rgba(194,52,43,0.35)] transition-colors duration-150 hover:bg-[#A62820] whitespace-nowrap"
                >
                  Tra cứu hợp đồng
                </Link>
                <a
                  href={BRAND_446.zaloUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bank-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/8 px-4 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-white/15 whitespace-nowrap"
                >
                  Chat Zalo hẹn lịch
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar — WCAG AA darkened red (#C2342B) background strip with dock clearance */}
      <div className="border-t border-white/10 bg-[#C2342B]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-sm text-white sm:flex-row sm:px-6 lg:px-8 lg:pr-60">
          <p>
            © {new Date().getFullYear()} {BRAND_446.brandName} — Địa chỉ: {BRAND_446.headquartersAddress}.
          </p>
          <p className="shrink-0 font-semibold tabular-nums">
            Định giá tới 85% • Lãi BLDS ≤ 20%/năm (tổng phí 3,5–4%/30 ngày) • Bảo mật NĐ 13/2023
          </p>
        </div>
      </div>
    </footer>
  );
}
