'use client';

/**
 * @fileoverview Lưới 6 sản phẩm cầm cố nổi bật :
 * card ảnh thật 16/10 + tên H3 + dòng định giá + dải mức vay tabular + nút ghost đáy.
 * Ảnh map từ public/images/prod-*.jpg; hạn mức lấy theo bảng định giá & chính sách hiện hành.
 */

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { AppraisalMode, AssetCategoryCode } from '@webcamdo/contracts';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';

interface ServiceProductCard {
  readonly id: string;
  readonly title: string;
  readonly valuationLine: string;
  readonly loanRangeLabel: string;
  readonly imageUrl: string;
  readonly imageAlt: string;
  readonly category: AssetCategoryCode;
  readonly defaultMode: AppraisalMode;
  readonly sampleAmountVnd: string;
  /** Nhãn CTA đa dạng theo từng danh mục — không còn 6 nút chữ y hệt. */
  readonly ctaLabel: string;
  /** Chip thương hiệu con gộp danh mục (vd: Air Blade • Vario gộp vào card xe máy). */
  readonly brandChip?: string;
}

const SIX_SERVICE_PRODUCTS: readonly ServiceProductCard[] = [
  {
    id: 'svc-car',
    title: 'Cầm Xe Ô Tô',
    valuationLine: 'Định giá tới 85% giá trị tài sản',
    loanRangeLabel: 'Mức vay 50 triệu – 2 tỷ đồng',
    imageUrl: '/images/prod-mazda3.jpg',
    imageAlt:
      'Xe sedan Mazda 3 định giá tới 85% giá trị khi cầm ô tô tại Cầm Đồ Thảo Ty',
    category: AssetCategoryCode.CAR,
    defaultMode: AppraisalMode.DOORSTEP,
    sampleAmountVnd: '350000000',
    ctaLabel: 'Xem hạn mức',
  },
  {
    id: 'svc-scooter',
    title: 'Xe Máy',
    valuationLine: 'Định giá tới 85% giá trị tài sản',
    loanRangeLabel: 'Mức vay 5 triệu – 150 triệu đồng',
    imageUrl: '/images/prod-scooter.jpg',
    imageAlt:
      'Dịch vụ cầm xe máy các hãng định giá tới 85% giải ngân nhanh 15 phút',
    category: AssetCategoryCode.MOTORBIKE,
    defaultMode: AppraisalMode.DOORSTEP,
    sampleAmountVnd: '25000000',
    ctaLabel: 'Xem định giá',
    brandChip: 'Xe tay ga • Xe số • Xe côn',
  },
  {
    id: 'svc-moto-installment',
    title: 'Xe Đang Trả Góp Ngân Hàng',
    valuationLine: 'Nhận xe đang trả góp ngân hàng • Xe thiếu giấy tờ',
    loanRangeLabel: 'Mức vay 3 triệu – 40 triệu đồng',
    imageUrl: '/images/studio-motorbike.jpg',
    imageAlt:
      'Dịch vụ hỗ trợ cầm xe máy và xe đang trả góp ngân hàng, xe thiếu giấy tờ uy tín bảo mật tại Cầm Đồ Thảo Ty',
    category: AssetCategoryCode.MOTORBIKE,
    defaultMode: AppraisalMode.DOORSTEP,
    sampleAmountVnd: '15000000',
    ctaLabel: 'Đăng ký tư vấn',
    brandChip: 'Đang trả góp ngân hàng • Xe thiếu giấy tờ',
  },
  {
    id: 'svc-phone',
    title: 'Điện Thoại iPhone',
    valuationLine: 'Định giá tới 85% • Tem vỡ ký tươi',
    loanRangeLabel: 'Mức vay 5 triệu – 50 triệu đồng',
    imageUrl: '/images/prod-iphone.jpg',
    imageAlt:
      'Điện thoại iPhone 16 Pro Max được định giá tới 85% và niêm phong bảo quản an toàn',
    category: AssetCategoryCode.PHONE,
    defaultMode: AppraisalMode.AT_BRANCH,
    sampleAmountVnd: '18000000',
    ctaLabel: 'Định giá ngay',
  },
  {
    id: 'svc-laptop',
    title: 'Laptop & MacBook',
    valuationLine: 'Định giá tới 85% • Túi tĩnh điện ESD',
    loanRangeLabel: 'Mức vay 10 triệu – 80 triệu đồng',
    imageUrl: '/images/prod-tech.jpg',
    imageAlt:
      'MacBook Pro và laptop máy trạm được bảo quản tủ chống ẩm chuyên dụng',
    category: AssetCategoryCode.LAPTOP,
    defaultMode: AppraisalMode.AT_BRANCH,
    sampleAmountVnd: '28000000',
    ctaLabel: 'Xem hạn mức',
  },
  {
    id: 'svc-camera',
    title: 'Máy Ảnh & Lens',
    valuationLine: 'Định giá tới 85% • Tủ ẩm 45% RH',
    loanRangeLabel: 'Mức vay 15 triệu – 100 triệu đồng',
    imageUrl: '/images/prod-camera.jpg',
    imageAlt:
      'Máy ảnh Sony Alpha và ống kính cao cấp bảo quản tủ chống ẩm quang học',
    category: AssetCategoryCode.CAMERA,
    defaultMode: AppraisalMode.AT_BRANCH,
    sampleAmountVnd: '35000000',
    ctaLabel: 'Báo giá 30 giây',
  },
];

export function AssetCategoryAndFeaturedTabs() {
  return (
    <section
      data-testid="service-category-grid"
      aria-labelledby="service-grid-heading"
      className="bg-[var(--bank-canvas)] py-14 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="bank-kicker">Sản phẩm nhận cầm cố</p>
            <h2
              id="service-grid-heading"
              className="mt-3 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]"
            >
              Danh mục tài sản nhận cầm cố &amp; định giá cao
            </h2>
            <p className="mt-1.5 max-w-2xl text-[16px] leading-relaxed text-[#4F566B]">
              Mời Quý khách chọn danh mục tài sản để nhận hạn mức định giá sát thị trường.
            </p>
          </div>
          <Link
            href="/dinh-gia"
            className="bank-focus inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] px-2 py-1 text-[15px] font-bold text-[var(--bank-navy)] transition-colors duration-150 hover:text-[var(--bank-cobalt)]"
          >
            <span>Tra cứu bảng giá chi tiết</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {SIX_SERVICE_PRODUCTS.map((product) => (
            <article
              key={product.id}
              className="bank-card bank-card-lift flex h-full flex-col p-3"
            >
              <div className="bank-photo aspect-[16/10] w-full bg-[var(--bank-tint)]">
                <img
                  src={product.imageUrl}
                  alt={product.imageAlt}
                  width={640}
                  height={400}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
              </div>

              <div className="flex flex-1 flex-col px-2 pb-1 pt-4">
                <h3 className="text-[18px] font-bold leading-snug text-[var(--bank-navy-ink)]">
                  {product.title}
                </h3>
                {product.brandChip && (
                  <span className="mt-1.5 inline-flex w-fit items-center rounded-full bg-[var(--bank-tint)] px-2.5 py-1 text-sm font-semibold leading-snug text-[var(--bank-navy)]">
                    {product.brandChip}
                  </span>
                )}
                <p className="mt-1 text-[15px] font-semibold leading-snug text-[var(--bank-navy)]">
                  {product.valuationLine}
                </p>
                <p className="mt-2 text-[15px] leading-snug text-[#4F566B] tabular-nums">
                  {product.loanRangeLabel}
                </p>

                <div className="mt-auto pt-5">
                  <button
                    type="button"
                    data-category={product.category}
                    data-product-id={product.id}
                    onClick={() =>
                      triggerQuickLoanPrefill({
                        assetCategory: product.category,
                        appraisalMode: product.defaultMode,
                        estimatedLoanVnd: product.sampleAmountVnd,
                        modelName: '',
                      })
                    }
                    className="bank-btn bank-btn-ghost bank-focus w-full cursor-pointer"
                  >
                    <span>{product.ctaLabel}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
