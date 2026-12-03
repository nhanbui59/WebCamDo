import type { Metadata } from 'next';
import {
  AssetCategoryCode,
  BRAND_446,
} from '@webcamdo/contracts';
import { formatVnd } from '@webcamdo/ui';
import { getPortalValuationModels } from '@/lib/portal-api';
import { ValuationStudioSection } from '@/components/portal/ValuationStudioSection';

const PAGE_TITLE = 'Định Giá Cầm Đồ Trực Tuyến • Tới 85% Giá Trị';
const PAGE_DESC = `Tra cứu khung định giá tới 85% giá trị tài sản cho Xe máy (hỗ trợ xe đang trả góp ngân hàng & thiếu giấy tờ), Ô tô, iPhone, MacBook, Laptop và Máy ảnh. Tư vấn sau 3 phút — ${BRAND_446.hotlinePrimary}.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESC,
  alternates: {
    canonical: '/dinh-gia',
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: '/dinh-gia',
    siteName: BRAND_446.brandName,
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: [
      {
        url: '/images/studio-car.jpg',
        width: 880,
        height: 660,
        alt: `Bảng định giá cầm cố trực tuyến minh bạch tới 85% giá trị tại ${BRAND_446.brandName}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: ['/images/studio-car.jpg'],
  },
};

const VALID_CATEGORIES = new Set<string>(Object.values(AssetCategoryCode));

const STUDIO_HERO_IMAGES: Readonly<
  Record<string, readonly [src: string, alt: string]>
> = {
  CAR: [
    '/images/studio-car.jpg',
    `Ô tô studio nền sáng chuẩn ngân hàng trên bệ định giá của ${BRAND_446.brandName}`,
  ],
  MOTORBIKE: [
    '/images/studio-motorbike.jpg',
    `Xe máy studio nền sáng chuẩn ngân hàng trên bệ định giá của ${BRAND_446.brandName}`,
  ],
  PHONE: [
    '/images/studio-phone.jpg',
    `Điện thoại smartphone studio nền sáng trên khay định giá ${BRAND_446.brandName}`,
  ],
  LAPTOP: [
    '/images/studio-laptop.jpg',
    `Laptop MacBook studio nền sáng trên khay định giá ${BRAND_446.brandName}`,
  ],
  CAMERA: [
    '/images/studio-camera.jpg',
    `Máy ảnh DSLR studio nền sáng trên khay định giá ${BRAND_446.brandName}`,
  ],
};

const DEFAULT_STUDIO_HERO: readonly [src: string, alt: string] =
  STUDIO_HERO_IMAGES.CAR!;

export default async function ValuationDirectoryPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly category?: string | undefined }>;
}) {
  const [models, resolvedParams] = await Promise.all([
    getPortalValuationModels(),
    searchParams,
  ]);

  const rawCategory = resolvedParams.category;
  const initialCategoryFilter =
    rawCategory && VALID_CATEGORIES.has(rawCategory)
      ? (rawCategory as AssetCategoryCode)
      : undefined;

  const studioHero = initialCategoryFilter
    ? (STUDIO_HERO_IMAGES[initialCategoryFilter] ?? DEFAULT_STUDIO_HERO)
    : DEFAULT_STUDIO_HERO;

  return (
    <main className="bg-[var(--bank-canvas)]">
      {/* Compact Dark Obsidian + Gold Hero */}
      <section className="bank-hero py-10 sm:py-12 lg:py-14">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="min-w-0 lg:col-span-7">
              <span className="inline-flex items-center gap-2.5 text-[14px] font-bold text-[#FFE082]">
                <span
                  aria-hidden="true"
                  className="h-[18px] w-[3px] shrink-0 rounded-full bg-[#FFE082]"
                />
                Biểu phí công khai • Định giá tới 85% giá trị tài sản
              </span>

              <h1 className="mt-3 text-balance text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)] sm:text-[34px] lg:text-[38px]">
                Định giá tài sản trực tuyến &amp; Bảng tính chi phí minh bạch
              </h1>
              <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-[#F3ECE0] sm:text-base">
                Tra cứu nhanh khung hạn mức giải ngân theo từng dòng xe và thiết bị. Lãi vay
                trong hạn (&le;&nbsp;20%/năm Điều 468 BLDS), phí thẩm định và phí bảo quản két
                niêm phong được hạch toán tách bạch.
              </p>

              {/* Stat strip on dark hero */}
              <dl className="mt-6 grid max-w-3xl grid-cols-1 gap-4 border-t border-white/20 pt-5 tabular-nums sm:grid-cols-3 sm:gap-5">
                <div className="min-w-0">
                  <dt className="text-[14px] font-semibold text-[#E5DEC9]">
                    Lãi trong hạn chuẩn luật định
                  </dt>
                  <dd className="bank-stat on-dark mt-1 text-[19px] !text-white sm:text-[21px]">
                    18,25%
                    <span className="ml-1 text-[15px] font-semibold text-[#E5DEC9]">
                      /năm (&le; 20% BLDS)
                    </span>
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-[14px] font-semibold text-[#E5DEC9]">
                    Phí phạt chuộc sớm
                  </dt>
                  <dd className="bank-stat on-dark mt-1 text-[19px] !text-[#FFE082] sm:text-[21px]">
                    {formatVnd(0)}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-[14px] font-semibold text-[#E5DEC9]">
                    Để lại SĐT gọi báo giá &amp; hẹn gặp sau
                  </dt>
                  <dd className="bank-stat on-dark mt-1 text-[19px] !text-[#FFE082] sm:text-[21px]">
                    03 phút
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-md -rotate-[1.5deg] lg:max-w-none">
                <div className="bank-photo relative aspect-[4/3] w-full">
                  <img
                    src={studioHero[0]}
                    alt={studioHero[1]}
                    width={880}
                    height={660}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    className="h-full w-full object-cover object-center"
                  />
                  <div className="bank-photo-scrim" aria-hidden="true" />
                  <p className="absolute inset-x-0 bottom-0 z-[1] px-4 pb-3.5 text-[14px] font-semibold leading-snug text-white">
                    Ô tô • Xe máy • Điện thoại • Laptop • Máy ảnh
                    <span className="mx-1.5 text-[#FFE082]" aria-hidden="true">—</span>
                    <span className="whitespace-nowrap">Đồng kiểm 6 góc</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ValuationStudioSection
        initialModels={models}
        mode="directory"
        initialCategoryFilter={initialCategoryFilter}
      />
    </main>
  );
}
