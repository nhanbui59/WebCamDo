import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, QrCode, PhoneCall } from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';

export const metadata: Metadata = {
  title: '404 — Không tìm thấy trang',
  alternates: {},
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function PortalNotFoundPage() {
  return (
    <main>
      <div className="bank-hero">
        <div className="relative z-10 mx-auto max-w-[760px] px-4 py-14 text-center sm:px-6 sm:py-20">
          <p className="inline-flex items-center justify-center gap-2.5 text-[14px] font-bold text-[#FFE082]">
            <span
              aria-hidden="true"
              className="h-[18px] w-[3px] rounded-full bg-[#FFE082]"
            />
            Mã trạng thái 404 — Không tìm thấy trang
          </p>
          <p
            aria-hidden="true"
            className="bank-stat on-dark mt-5 text-[56px] !text-[#FFE082] tabular-nums sm:text-[64px]"
          >
            404
          </p>
          <h1 className="mt-2 text-balance text-[28px] font-extrabold leading-[1.2] tracking-[-0.02em] text-white sm:text-[34px]">
            Đường dẫn Quý khách truy cập hiện không tồn tại
          </h1>
          <p className="mx-auto mt-3.5 max-w-xl text-[16px] leading-[1.6] text-[#F3ECE0]">
            Liên kết có thể đã thay đổi hoặc nhập chưa chính xác. Quý khách có
            thể quay về trang chủ để định giá tài sản trực tuyến hoặc tra cứu hợp
            đồng và dư nợ cầm cố.
          </p>
        </div>
      </div>

      <div className="bg-[var(--bank-canvas)] py-12 sm:py-14">
        <div className="mx-auto max-w-[760px] px-4 sm:px-6">
          <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <Link
              href="/"
              className="bank-btn bank-btn-primary bank-focus min-h-[48px] py-2.5"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>Về trang chủ {BRAND_446.brandName}</span>
            </Link>
            <Link
              href="/tra-cuu"
              className="bank-btn bank-btn-ghost bank-focus min-h-[48px] py-2.5"
            >
              <QrCode className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
              <span>Tra cứu hợp đồng &amp; dư nợ</span>
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-[14px] text-[#4F566B] sm:text-[15px]">
            <span>Tổng đài hỗ trợ thẩm định &amp; CSKH:</span>
            <a
              href={BRAND_446.hotlineTelHref}
              className="bank-focus inline-flex min-h-[44px] items-center gap-1.5 font-bold whitespace-nowrap text-[var(--bank-navy)] tabular-nums transition-colors duration-150 hover:text-[var(--bank-cobalt)]"
            >
              <PhoneCall className="h-4 w-4 shrink-0" />
              <span>{BRAND_446.hotlinePrimary}</span>
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
