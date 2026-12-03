'use client';

import Link from 'next/link';
import {
  PhoneCall,
  ArrowRight,
  ShieldCheck,
  Umbrella,
  Landmark,
  Scale,
  TrendingUp,
  Zap,
  Lock,
  ClipboardCheck,
  MessageCircle,
  MapPin,
  Clock,
  Navigation,
  CalendarCheck2,
  Home,
} from 'lucide-react';
import {
  AppraisalMode,
  AssetCategoryCode,
  BRAND_446,
  type BranchLocationDto,
} from '@webcamdo/contracts';
import { formatVnd } from '@webcamdo/ui';
import { FALLBACK_BRANCHES } from '@/lib/portal-seed-data';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

interface TrustStoriesPressAndBranchesProps {
  readonly initialBranches?: readonly BranchLocationDto[];
}

const WHY_REASONS = [
  {
    icon: Scale,
    title: 'Lãi minh bạch ≤ 20%/năm',
    desc: 'Trần Điều 468 Bộ luật Dân sự — hiện áp dụng 18,25%/năm (~1,5%/tháng), hợp đồng ghi rõ từng kỳ 30 ngày.',
  },
  {
    icon: TrendingUp,
    title: 'Định giá tới 85% giá trị',
    desc: 'Tư vấn hạn mức sát giá thị trường qua điện thoại hoặc Zalo trong 3 phút, hỗ trợ hẹn thẩm định tận nơi.',
  },
  {
    icon: Zap,
    title: 'Hẹn gặp nhanh — Giải ngân 15 phút',
    desc: 'Chuyên viên liên hệ chốt lịch hẹn thuận tiện cho Quý khách, ký hợp đồng nhận tiền mặt hoặc chuyển khoản Napas 24/7.',
  },
  {
    icon: ShieldCheck,
    title: 'Niêm phong tem vỡ + Két PCCC',
    desc: 'Tem vỡ chữ ký tươi, tủ chống ẩm & két sắt 2 lớp chuẩn PCCC, cam kết bằng văn bản đền bù 150% nếu niêm phong bị tác động.',
  },
  {
    icon: Lock,
    title: 'Bảo vệ dữ liệu cá nhân (NĐ 13/2023)',
    desc: 'Tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân; số điện thoại & địa chỉ lưu trữ mã hóa chuẩn AES-256-GCM.',
  },
  {
    icon: ClipboardCheck,
    title: 'Nhận xe đang trả góp ngân hàng',
    desc: 'Hỗ trợ thẩm định chu đáo xe đủ cà vẹt, xe đang trả góp ngân hàng hoặc xe thiếu giấy tờ với quy trình rõ ràng, lịch sự.',
  },
] as const;

interface IllustrativeScenario {
  readonly id: string;
  readonly customer: string;
  readonly role: string;
  readonly contractHint: string;
  readonly quote: string;
  readonly areaLabel: string;
  readonly highlightNote?: string;
}

const ILLUSTRATIVE_SCENARIOS: readonly IllustrativeScenario[] = [
  {
    id: 'story-1',
    customer: 'Tình huống doanh chủ cần vốn lưu động',
    role: 'Xưởng sản xuất & thương mại • Quận 10, TP.HCM',
    contractHint: `Vay Cà vẹt Ô tô • Giải ngân ${formatVnd(250000000)}`,
    quote:
      'Để lại số điện thoại trên cổng trực tuyến, chuyên viên liên hệ trong 3 phút hẹn thẩm định giấy tờ tận nơi kín đáo. Hoàn tất đối chiếu đăng ký xe và giải ngân chuyển khoản Napas 24/7 trong 15 phút, vẫn giữ xe phục vụ công việc.',
    areaLabel: 'Quận 10, TP.HCM',
    highlightNote: 'Thẩm định tận nơi miễn phí',
  },
  {
    id: 'story-2',
    customer: 'Tình huống cầm thiết bị công nghệ ngắn ngày',
    role: 'Thiết kế đồ họa & sáng tạo • Quận Bình Thạnh, TP.HCM',
    contractHint: 'Cầm MacBook Pro M3 Pro • Niêm phong tem vỡ ký tươi',
    quote:
      'Tra cứu khung định giá trước trên web rồi hẹn giờ ghé PGD. Thiết bị được tắt nguồn ngay trước mặt, chủ tài sản trực tiếp ký tên lên tem vỡ dán miệng túi chống ẩm. Tất toán trước hạn hoàn toàn 0 đ phí phạt.',
    areaLabel: 'Bình Thạnh, TP.HCM',
    highlightNote: 'Chuộc sớm 0 đ phí phạt',
  },
  {
    id: 'story-3',
    customer: 'Tình huống tra cứu dư nợ & gia hạn linh hoạt',
    role: 'Kinh doanh tự do • Quận Gò Vấp, TP.HCM',
    contractHint: 'Cầm xe máy • Tra cứu sao kê 2 lớp bảo mật',
    quote:
      'Đến kỳ đóng lãi chỉ cần mở trang Tra cứu nhập Mã hợp đồng và 4 số cuối điện thoại để kiểm tra chính xác lãi kỳ này và tổng tất toán chuộc tài sản hôm nay, sau đó gia hạn thuận tiện tại PGD hoặc liên hệ Hotline hướng dẫn.',
    areaLabel: 'Gò Vấp, TP.HCM',
    highlightNote: 'Sao kê tách bạch',
  },
];

const TRUST_SEALS = [
  { icon: ShieldCheck, label: 'Bảo mật thông tin theo Nghị định 13/2023/NĐ-CP' },
  { icon: Umbrella, label: 'Cam kết hợp đồng đền bù niêm phong 150%' },
  { icon: Landmark, label: 'Điều 468 BLDS — Lãi trong hạn ≤ 20%/năm' },
] as const;

const KNOWLEDGE_CARDS = [
  {
    href: '/dinh-gia?category=CAR',
    ctaLabel: 'Xem định giá',
    title: 'Cầm cavet ô tô — giữ xe đi lại',
    desc: 'Vay theo đăng ký xe chính chủ, hẹn thẩm định tận nơi, hạn mức tới 2 tỷ đồng.',
    imageUrl: '/images/studio-car.jpg',
    imageAlt: 'Dịch vụ cầm ô tô và đăng ký xe ô tô định giá tới 85% tại Cầm Đồ Thảo Ty',
  },
  {
    href: '/dinh-gia?category=MOTORBIKE',
    ctaLabel: 'Xem định giá',
    title: 'Cầm xe máy & xe đang trả góp ngân hàng',
    desc: 'Hỗ trợ các dòng xe máy tới 150 triệu đồng, nhận cả xe đang trả góp ngân hàng hoặc xe thiếu giấy tờ.',
    imageUrl: '/images/studio-motorbike.jpg',
    imageAlt: 'Dịch vụ cầm xe máy và xe đang trả góp ngân hàng tại Cầm Đồ Thảo Ty',
  },
  {
    href: '/dinh-gia?category=PHONE',
    ctaLabel: 'Xem định giá',
    title: 'Cầm MacBook & iPhone định giá tới 85%',
    desc: 'Niêm phong tem vỡ chữ ký tươi, tủ chống ẩm điện tử bảo quản an toàn.',
    imageUrl: '/images/studio-laptop.jpg',
    imageAlt: 'Cầm MacBook Pro và iPhone niêm phong tem vỡ bảo mật dữ liệu',
  },
  {
    href: '/thanh-ly',
    ctaLabel: 'Xem hàng thanh lý',
    title: 'Kho hàng thanh lý tiết kiệm tới 30%',
    desc: 'Tài sản đã kiểm định kỹ thuật đa điểm — đặt giữ miễn phí 15 phút hẹn xem trực tiếp.',
    imageUrl: '/images/studio-camera.jpg',
    imageAlt: 'Máy ảnh và thiết bị công nghệ thanh lý đã kiểm định nguyên bản',
  },
] as const;

const HCMC_DOORSTEP_AREAS = [
  'Quận 1, 3, 4, 5, 6, 7, 8',
  'Quận 10, 11, 12, Phú Nhuận',
  'Tân Bình, Tân Phú, Bình Tân',
  'Bình Thạnh, Gò Vấp, TP. Thủ Đức',
] as const;

export function TrustStoriesPressAndBranches({
  initialBranches,
}: TrustStoriesPressAndBranchesProps) {
  const primaryBranch =
    (initialBranches && initialBranches.length > 0 ? initialBranches[0] : FALLBACK_BRANCHES[0]) ??
    FALLBACK_BRANCHES[0]!;
  const cleanTelHref = `tel:${primaryBranch.phone.replace(/\D/g, '')}`;
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    BRAND_446.headquartersAddress,
  )}`;

  return (
    <>
      {/* Part 1: Vì sao chọn chúng tôi */}
      <ScrollReveal>
        <section id="vi-sao-chon-446" className="bg-[#1a1a1a] py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="bank-kicker-gold justify-center">6 cam kết minh bạch</p>
              <h2 className="mt-3 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-white sm:text-[28px]">
                Vì sao khách hàng tin chọn {BRAND_446.brandName}?
              </h2>
              <p className="mt-2 text-[16px] leading-relaxed text-gray-300">
                Chỉ cần để lại số điện thoại — báo giá sát thực tế, hẹn gặp linh hoạt, kín đáo và đúng cam kết hợp đồng.
              </p>
            </div>

            <ScrollReveal
              stagger
              className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {WHY_REASONS.map((reason) => {
                const ReasonIcon = reason.icon;
                return (
                  <article
                    key={reason.title}
                    className="dark-glass-card flex h-full flex-col p-5 sm:p-6"
                  >
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#FFE082]/35 bg-[#D5B35C]/20 shadow-[0_0_16px_rgba(213,179,92,0.2)]">
                      <ReasonIcon aria-hidden="true" className="h-5 w-5 text-[#FFE082]" />
                    </span>
                    <h3 className="mt-3.5 text-[17px] font-bold leading-snug text-white">
                      {reason.title}
                    </h3>
                    <p className="mt-1.5 text-[14.5px] font-medium leading-[1.55] text-[#E5DEC9]">
                      {reason.desc}
                    </p>
                  </article>
                );
              })}
            </ScrollReveal>
          </div>
        </section>
      </ScrollReveal>

      {/* Part 2: Tình huống giao dịch minh họa + Gói dịch vụ trọng tâm */}
      <section
        id="ve-he-thong-446"
        className="border-t border-[var(--bank-line)] bg-[var(--bank-canvas)] py-14 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <ScrollReveal>
            <div>
              <div className="mx-auto max-w-2xl text-center">
                <p className="bank-kicker">Tình huống giao dịch tiêu biểu</p>
                <h2 className="mt-3 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]">
                  Trải nghiệm giao dịch minh bạch tại {BRAND_446.brandName}
                </h2>
                <p className="mt-2 text-[16px] leading-relaxed text-[#4F566B]">
                  Minh họa các phương án cầm cố phổ biến theo đúng quy trình giải ngân 15 phút và biểu phí niêm yết công khai.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
                {ILLUSTRATIVE_SCENARIOS.map((story, idx) => (
                  <article
                    key={story.id}
                    className="bank-card bank-card-lift flex h-full flex-col p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[14px] font-semibold text-[#4F566B]">
                        Tình huống minh họa • {story.areaLabel}
                      </p>
                      {story.highlightNote && (
                        <span className="rounded-md bg-[var(--bank-tint)] px-2.5 py-1 text-sm font-bold text-[var(--bank-navy)]">
                          {story.highlightNote}
                        </span>
                      )}
                    </div>

                    <p className="mt-3.5 text-[15px] leading-[1.6] text-[var(--bank-navy-ink)]">
                      &ldquo;{story.quote}&rdquo;
                    </p>

                    <div className="mt-auto flex items-center gap-3.5 pt-6">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--bank-tint)] text-[15px] font-extrabold text-[var(--bank-navy)] tabular-nums">
                        0{idx + 1}
                      </span>
                      <span className="min-w-0">
                        <strong className="block text-[15px] font-bold text-[var(--bank-navy-ink)]">
                          {story.customer}
                        </strong>
                        <span className="mt-0.5 block text-[14px] leading-snug text-[#4F566B]">
                          {story.role}
                        </span>
                        <span className="mt-1 block text-[14px] font-semibold leading-snug text-[var(--bank-navy)] tabular-nums">
                          {story.contractHint}
                        </span>
                      </span>
                    </div>
                  </article>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
                {TRUST_SEALS.map((seal) => {
                  const SealIcon = seal.icon;
                  return (
                    <span
                      key={seal.label}
                      className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--bank-line-strong)] bg-white px-4 py-2 text-[14px] font-semibold text-[var(--bank-navy-ink)]"
                    >
                      <SealIcon
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--bank-navy)]"
                      />
                      {seal.label}
                    </span>
                  );
                })}
              </div>
            </div>
          </ScrollReveal>

          {/* Gói dịch vụ trọng tâm */}
          <div id="kien-thuc-cam-do" className="mt-14 sm:mt-16">
            <div className="min-w-0">
              <p className="bank-kicker">Gói dịch vụ trọng tâm</p>
              <h2 className="mt-3 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]">
                Chọn gói dịch vụ phù hợp nhu cầu của Quý khách
              </h2>
              <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-[#4F566B]">
                Bốn nhóm tài sản phổ biến nhất kèm bảng định giá tới 85% và biểu phí minh bạch.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {KNOWLEDGE_CARDS.map((card) => (
                <Link
                  key={card.href}
                  href={card.href}
                  className="bank-card bank-card-lift bank-focus group flex h-full flex-col p-3"
                >
                  <div className="bank-photo aspect-[16/10] w-full bg-[var(--bank-tint)]">
                    <img
                      src={card.imageUrl}
                      alt={card.imageAlt}
                      width={560}
                      height={350}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>
                  <div className="flex flex-1 flex-col px-2 pb-1 pt-4">
                    <h3 className="text-[16px] font-bold leading-snug text-[var(--bank-navy-ink)]">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-[1.5] text-[#4F566B]">
                      {card.desc}
                    </p>
                    <span className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 pt-3 text-[14px] font-extrabold text-[var(--bank-navy)]">
                      <span>{card.ctaLabel}</span>
                      <ArrowRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                      />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Part 3: Single Storefront & HCMC Doorstep Coverage (id="he-thong-pgd" preserved for deep links) */}
      <section
        id="he-thong-pgd"
        aria-labelledby="branch-directory-heading"
        className="scroll-mt-28 xl:scroll-mt-44 border-t border-[var(--bank-line)] bg-[var(--cd-cream)] py-14 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="bank-kicker-gold">Địa chỉ giao dịch chính thức</p>
            <h2
              id="branch-directory-heading"
              className="mt-2.5 text-[24px] font-extrabold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]"
            >
              {BRAND_446.brandName} — Địa chỉ cửa hàng &amp; Hỗ trợ tận nơi TP.HCM
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#4F566B] sm:text-base">
              Quý khách có thể đến giao dịch trực tiếp tại{' '}
              <strong className="text-[#111827]">{BRAND_446.headquartersAddress}</strong> hoặc đặt
              lịch chuyên viên đến thẩm định &amp; giải ngân tận nơi tại các quận TP.HCM.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Primary Storefront Card */}
            <article className="bank-card flex h-full flex-col p-6 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 text-[20px] font-extrabold leading-snug text-[var(--bank-navy-ink)]">
                  {BRAND_446.brandName}
                </h3>
                <span className="shrink-0 rounded-lg bg-[var(--bank-tint)] px-3 py-1 text-sm font-bold text-[var(--bank-navy)]">
                  Diên Hồng • TP.HCM
                </span>
              </div>

              <div className="mt-4 space-y-2.5 text-[15px] text-[#334155]">
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#C2342B]" />
                  <span className="min-w-0 font-semibold text-[#111827]">
                    {BRAND_446.headquartersAddress}
                  </span>
                </p>
                <p className="flex items-start gap-2.5 tabular-nums">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--bank-navy)]" />
                  <span className="min-w-0">
                    Giờ mở cửa: {primaryBranch.openHours}
                  </span>
                </p>
              </div>

              <ul className="mt-4 mb-5 space-y-1.5 text-[14.5px] font-medium text-[#4F566B]">
                <li>• Nhận cầm Ô tô, Xe máy (hỗ trợ cả xe đang trả góp ngân hàng &amp; thiếu giấy tờ), Điện thoại, Laptop &amp; Máy ảnh.</li>
                <li>• Niêm phong tem vỡ chữ ký tươi, lưu kho két bảo quản an toàn, giải ngân trong 15 phút.</li>
              </ul>

              <div className="mt-auto flex flex-wrap items-center gap-2.5 border-t border-dashed border-[var(--bank-line-strong)] pt-4">
                <a
                  href={cleanTelHref}
                  className="bank-btn bank-btn-accent bank-focus whitespace-nowrap vnd-num"
                >
                  <PhoneCall className="h-4 w-4 shrink-0" />
                  <span>Gọi {BRAND_446.hotlinePrimary}</span>
                </a>
                <a
                  href={BRAND_446.zaloUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bank-btn bank-focus whitespace-nowrap rounded-xl bg-[#0068FF] px-4 text-white hover:bg-[#0052CC]"
                >
                  <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                  <span>Chat Zalo</span>
                </a>
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bank-btn bank-btn-ghost bank-focus whitespace-nowrap"
                >
                  <Navigation className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                  <span>Chỉ đường</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    triggerQuickLoanPrefill({
                      branchId: primaryBranch.id,
                      appraisalMode: AppraisalMode.AT_BRANCH,
                      forceModal: true,
                    })
                  }
                  className="bank-btn bank-btn-primary bank-focus whitespace-nowrap"
                >
                  <CalendarCheck2 className="h-4 w-4 shrink-0" />
                  <span>Đặt lịch ghé cửa hàng</span>
                </button>
              </div>
            </article>

            {/* HCMC Doorstep Coverage Card */}
            <article className="bank-card flex h-full flex-col p-6 lg:col-span-5">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#8B5E00]">
                  <Home className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[19px] font-extrabold leading-snug text-[var(--bank-navy-ink)]">
                    Hỗ trợ tận nơi các quận TP.HCM
                  </h3>
                  <p className="mt-1 text-sm font-medium text-[#4F566B]">
                    Thẩm định &amp; giải ngân tận nơi kín đáo, lịch sự khắp Sài Gòn
                  </p>
                </div>
              </div>

              <ul className="mt-4 grid grid-cols-1 gap-2 text-[14.5px] font-semibold text-[#1F2937]">
                {HCMC_DOORSTEP_AREAS.map((area) => (
                  <li
                    key={area}
                    className="flex items-center gap-2 rounded-xl border border-[var(--bank-line)] bg-[var(--bank-tint)] px-3.5 py-2.5"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-[#C2342B]" />
                    <span className="min-w-0">{area}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-5">
                <button
                  type="button"
                  onClick={() =>
                    triggerQuickLoanPrefill({
                      branchId: primaryBranch.id,
                      appraisalMode: AppraisalMode.DOORSTEP,
                      forceModal: true,
                    })
                  }
                  className="bank-btn bank-btn-primary bank-focus w-full whitespace-normal text-center"
                >
                  <span>Đặt lịch thẩm định tận nơi TP.HCM</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </article>
          </div>

          {/* Appointment Callout Band — Để lại SĐT & Hẹn khách */}
          <ScrollReveal>
            <div className="dark-section mt-12 sm:mt-14 rounded-[24px] p-6 sm:p-8 lg:p-10 text-white border border-[#D5B35C]/45 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.38)]">
              <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="min-w-0 lg:col-span-7">
                  <p className="bank-kicker-gold">Phục vụ tận tâm &amp; bảo mật theo NĐ 13/2023</p>
                  <h3 className="mt-2.5 text-[24px] font-extrabold leading-[1.22] text-white sm:text-[28px]">
                    Quý khách để lại số điện thoại — Chuyên viên tư vấn &amp; hẹn gặp sau 3 phút
                  </h3>
                  <p className="mt-2.5 text-[15.5px] leading-relaxed text-[#F3ECE0]">
                    {BRAND_446.brandName} nhận cầm Xe máy (hỗ trợ cả xe đang trả góp ngân hàng, xe thiếu giấy
                    tờ), Ô tô, Điện thoại, Laptop và Máy ảnh. Giao dịch trực tiếp tại 446 Bà Hạt,
                    Diên Hồng, Hồ Chí Minh hoặc hỗ trợ tận nơi các quận TP.HCM.
                  </p>
                </div>

                <div className="min-w-0 flex flex-col gap-3 lg:col-span-5">
                  <button
                    type="button"
                    onClick={() =>
                      triggerQuickLoanPrefill({
                        assetCategory: AssetCategoryCode.MOTORBIKE,
                        appraisalMode: AppraisalMode.DOORSTEP,
                        forceModal: true,
                      })
                    }
                    style={{
                      background:
                        'linear-gradient(135deg, #FFF3B0 0%, #E5B84B 52%, #C89628 100%)',
                    }}
                    className="bank-btn bank-focus min-h-[48px] w-full cursor-pointer px-5 font-extrabold text-[#111111] whitespace-nowrap shadow-[0_6px_24px_rgba(229,184,75,0.35)] hover:brightness-105"
                  >
                    <span>Đăng ký nhận tư vấn ngay</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#111111]" />
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <a
                      href={BRAND_446.hotlineTelHref}
                      className="bank-focus inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border-2 border-[#FFE082]/75 bg-white/10 px-4 text-[15px] font-extrabold text-white whitespace-nowrap transition-colors hover:border-[#FFE082] hover:bg-white/20 tabular-nums"
                    >
                      <PhoneCall className="h-4 w-4 shrink-0 text-[#FF8A80]" />
                      <span>Gọi {BRAND_446.hotlinePrimary}</span>
                    </a>

                    <a
                      href={BRAND_446.zaloUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bank-focus inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#0068FF] px-4 text-[15px] font-extrabold text-white whitespace-nowrap shadow-[0_4px_14px_rgba(0,104,255,0.35)] transition-colors hover:bg-[#0052CC]"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                      <span>Chat Zalo ngay</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}
