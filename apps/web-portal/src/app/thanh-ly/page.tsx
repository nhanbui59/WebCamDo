import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, CheckCircle2, Clock, QrCode } from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';
import { getPortalLiquidationCatalog } from '@/lib/portal-api';
import { LiquidationShowcase } from '@/components/portal/LiquidationShowcase';

const PAGE_TITLE = 'Kho Hàng Thanh Lý Chính Hãng • Giữ Chỗ 15 Phút';
const PAGE_DESC = `Danh mục xe máy, ô tô, laptop, điện thoại và máy ảnh thanh lý chính hãng đã kiểm định đa điểm, đặt giữ miễn phí 15 phút hẹn xem trực tiếp. Hotline: ${BRAND_446.hotlinePrimary}.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESC,
  alternates: {
    canonical: '/thanh-ly',
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: '/thanh-ly',
    siteName: BRAND_446.brandName,
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: [
      {
        url: '/images/prod-scooter.jpg',
        width: 880,
        height: 660,
        alt: `Kho tài sản thanh lý chính hãng đã kiểm định đa điểm tại ${BRAND_446.brandName}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: ['/images/prod-scooter.jpg'],
  },
};

export default async function LiquidationCatalogPage() {
  const { items, isOffline } = await getPortalLiquidationCatalog();

  return (
    <main className="bg-[#F5F7FB]">
      {/* Deep Navy Digital-Banking Hero (small) */}
      <section className="bank-hero">
        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-12 pb-14 sm:px-6 sm:pt-14 sm:pb-16 lg:px-8 lg:pt-16 lg:pb-20">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2.5 text-sm font-bold text-[#FFE082]">
                <span className="h-[18px] w-[3px] shrink-0 rounded-full bg-[#FFE082]" aria-hidden="true" />
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFE082]" />
                <span>Kiểm định kỹ thuật &amp; pháp lý nguyên bản</span>
              </div>
              <h1 className="mt-3 text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)] text-balance sm:text-[34px] lg:text-[38px]">
                Kho hàng thanh lý chính hãng đã kiểm định kỹ thuật đa điểm
              </h1>
              <p className="mt-2.5 text-base leading-[1.55] text-[#F3ECE0]">
                Mọi tài sản thanh lý đều có nguồn gốc hợp đồng rõ ràng, nguyên bản không sửa
                chữa can thiệp. Để lại số điện thoại đặt giữ miễn phí 15 phút để chuyên viên hẹn
                Quý khách xem và nghiệm thu trực tiếp tại phòng giao dịch lưu giữ tài sản.
              </p>

              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-[#E5DEC9]">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
                  Hỗ trợ sang tên pháp lý hợp lệ
                </span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" />
                  Cam kết nguyên bản đa điểm
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-[#FFE082]" />
                  Đặt giữ trực tuyến 15 phút miễn phí
                </span>
              </div>
            </div>

            <aside className="bank-card w-full shrink-0 p-5 sm:p-6 lg:w-96">
              <div className="flex items-center gap-3">
                <span className="bank-tint-sq is-red" aria-hidden="true">
                  <QrCode className="h-5 w-5" />
                </span>
                <span className="text-[17px] font-bold leading-snug text-[var(--bank-navy-ink)]">
                  Cơ chế bảo vệ chủ tài sản tự động
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#4F566B]">
                Khi chủ hợp đồng hoàn tất đóng lãi gia hạn tại Phòng Giao Dịch hoặc theo hướng
                dẫn đối soát chính thức, hệ thống sổ cái tự động khóa niêm phong sản phẩm ngay
                lập tức để bảo vệ quyền lợi chủ sở hữu.
              </p>
              <Link
                href="/tra-cuu"
                className="bank-focus mt-2 inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-[var(--bank-cobalt)] underline underline-offset-4 hover:text-[var(--bank-navy)]"
              >
                <span>
                  Quý khách là chủ hợp đồng? Tra cứu{' '}
                  <span className="whitespace-nowrap">dư nợ &rarr;</span>
                </span>
              </Link>
            </aside>
          </div>
        </div>
      </section>

      {/* Transparency example strip (figures already on this page: 0 deposit + 15-minute hold) */}
      <section
        aria-label="Quy tắc giữ chỗ minh bạch"
        className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 sm:pt-10 lg:px-8"
      >
        <div
          style={{ borderColor: 'rgba(245,166,35,0.45)' }}
          className="bank-card flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-7 sm:p-6"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="bank-tint-sq is-gold" aria-hidden="true">
              <Clock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="bank-stat text-[30px] sm:text-[32px]">0&nbsp;₫</span>
                <span className="text-[15px] font-semibold text-[#4F566B]">
                  đặt cọc khi giữ chỗ trực tuyến
                </span>
              </div>
              <p className="mt-1 text-sm leading-[1.5] text-[#4F566B]">
                Quý khách không cần đặt cọc trước — chuyên viên liên hệ chuẩn bị sẵn sản phẩm và
                biên bản kiểm định để hẹn xem trực tiếp.
              </p>
            </div>
          </div>

          <div
            className="hidden w-px shrink-0 self-stretch bg-[#E3E9F2] sm:block"
            aria-hidden="true"
          />

          <div className="min-w-0 sm:text-right">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:justify-end">
              <span className="bank-stat text-[30px] sm:text-[32px]">15&nbsp;phút</span>
              <span className="text-[15px] font-semibold text-[#4F566B]">
                giữ chỗ hẹn xem sản phẩm
              </span>
            </div>
            <p className="mt-1 text-sm leading-[1.5] text-[#4F566B]">
              Đặt giữ trực tuyến miễn phí 100% trong 15 phút.
            </p>
          </div>
        </div>
      </section>

      <LiquidationShowcase
        initialItems={items}
        initialOffline={isOffline}
        mode="catalog"
      />
    </main>
  );
}
