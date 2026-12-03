'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import {
  ShieldCheck,
  ArrowRight,
  PhoneCall,
  MessageCircle,
  MapPin,
  Pause,
  Play,
} from 'lucide-react';
import {
  AppraisalMode,
  AssetCategoryCode,
  BRAND_446,
} from '@webcamdo/contracts';
import { formatVnd, formatVndShort } from '@webcamdo/ui';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';

interface CampaignSlide {
  readonly id: string;
  readonly pillTitle: string;
  readonly pillSub: string;
  readonly badge: string;
  readonly campaignHighlight?: string;
  readonly description: string;
  readonly imageUrl: string;
  readonly imageAlt: string;
  readonly captionTitle: string;
  readonly captionDetail: string;
  readonly prefillCategory: AssetCategoryCode;
  readonly prefillMode: AppraisalMode;
  readonly prefillAmountVnd: string;
}

const CAMPAIGN_SLIDES: readonly CampaignSlide[] = [
  {
    id: 'cavet-15p',
    pillTitle: 'Cầm Xe máy & Ô\u00A0tô',
    pillSub: 'Nhận cả xe đang trả góp ngân hàng',
    badge: 'Hỗ trợ tận nơi các quận TP.HCM • Nhận cả xe đang trả góp ngân hàng',
    description:
      'Cầm Đồ Thảo Ty chuyên nhận cầm Xe máy (hỗ trợ cả xe đang trả góp ngân hàng, xe thiếu giấy tờ), Ô tô, Điện thoại, Laptop & Máy ảnh định giá tới 85% giá trị tài sản. Giao dịch tại 446 Bà Hạt, Diên Hồng, Hồ Chí Minh hoặc hỗ trợ tận nơi các quận TP.HCM.',
    imageUrl: '/images/hero-advisor.jpg',
    imageAlt:
      'Chuyên viên tư vấn Cầm Đồ Thảo Ty hỗ trợ thẩm định lịch sự và bảo mật cho Quý khách',
    captionTitle: 'Tư vấn tận tâm — Hẹn gặp trực tiếp kín đáo',
    captionDetail: 'Kỳ hạn 03 – 12 tháng • Giải ngân trong 15 phút',
    prefillCategory: AssetCategoryCode.MOTORBIKE,
    prefillMode: AppraisalMode.DOORSTEP,
    prefillAmountVnd: '20000000',
  },
  {
    id: 'oto-doorstep',
    pillTitle: 'Cầm Ô tô — Thẩm định tận nơi',
    pillSub: 'Hạn mức tới 2 tỷ đồng',
    badge: 'Hỗ trợ tận nơi khắp các quận tại TP.HCM (Sài Gòn)',
    campaignHighlight: 'Nguồn vốn kinh doanh tới 2 tỷ đồng từ Đăng ký Ô tô chính chủ',
    description: `Chuyên viên ${BRAND_446.brandName} hỗ trợ thẩm định tận nơi các quận TP.HCM cho khoản vay từ ${formatVnd(
      BRAND_446.doorstepMinLoanVnd,
    )}. Giải ngân nhanh trong 15 phút, lịch sự và bảo mật tuyệt đối.`,
    imageUrl: '/images/hero-car.jpg',
    imageAlt:
      'Chủ xe ô tô SUV màu trắng nhận giải ngân gói vay theo đăng ký xe ô tô tại Cầm Đồ Thảo Ty',
    captionTitle: `Hạn mức giải ngân tới ${formatVnd(2000000000)}`,
    captionDetail: 'Kỳ hạn 03 – 12 tháng • Miễn phí trả gốc sớm',
    prefillCategory: AssetCategoryCode.CAR,
    prefillMode: AppraisalMode.DOORSTEP,
    prefillAmountVnd: '350000000',
  },
  {
    id: 'vault-seal-150',
    pillTitle: 'Niêm phong tem vỡ ký tươi',
    pillSub: 'iPhone, Laptop & Máy ảnh',
    badge: 'Tủ chống ẩm & Két sắt 2 lớp',
    campaignHighlight: 'Chữ ký tươi trên tem vỡ chống bóc — Lưu giữ kho két chuẩn PCCC',
    description:
      'Mọi thiết bị công nghệ điện thoại, laptop và máy ảnh đều được niêm phong trực tiếp trước mặt khách hàng, lưu giữ kho két 2 lớp đạt chuẩn PCCC và giám sát camera 24/7.',
    imageUrl: '/images/vault-seal.jpg',
    imageAlt:
      'MacBook và điện thoại được niêm phong trong túi bảo mật dán tem mã vạch bên cạnh két sắt điện tử',
    captionTitle: 'Túi niêm phong mã vạch định danh 2 lớp',
    captionDetail: 'Kỳ hạn 03 – 12 tháng • Đồng kiểm ngoại quan 6 góc',
    prefillCategory: AssetCategoryCode.PHONE,
    prefillMode: AppraisalMode.AT_BRANCH,
    prefillAmountVnd: '28000000',
  },
];

interface HeroCampaignSliderProps {
  readonly branchCount?: number;
}

export function HeroCampaignSlider({ branchCount: _branchCount }: HeroCampaignSliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const tablistRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setReducedMotion(query.matches);
    syncPreference();
    query.addEventListener('change', syncPreference);
    return () => query.removeEventListener('change', syncPreference);
  }, []);

  const isAutoRotationPaused = userPaused || interactionPaused || reducedMotion;

  useEffect(() => {
    if (isAutoRotationPaused) {
      return;
    }
    const durationMs = activeIndex === 0 ? 12000 : 6500;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % CAMPAIGN_SLIDES.length);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isAutoRotationPaused]);

  const focusCampaignTab = useCallback((index: number) => {
    const tabs = tablistRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]',
    );
    tabs?.[index]?.focus();
  }, []);

  const handleTablistKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = CAMPAIGN_SLIDES.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (activeIndex + 1) % count;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (activeIndex - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = count - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setActiveIndex(nextIndex);
      focusCampaignTab(nextIndex);
    }
  };

  const handleSectionBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setInteractionPaused(false);
    }
  };

  const current = CAMPAIGN_SLIDES[activeIndex] ?? CAMPAIGN_SLIDES[0]!;

  return (
    <section
      aria-label={`Chiến dịch tài chính cầm cố nổi bật ${BRAND_446.brandName}`}
      onMouseEnter={() => setInteractionPaused(true)}
      onMouseLeave={() => setInteractionPaused(false)}
      onFocus={() => setInteractionPaused(true)}
      onBlur={handleSectionBlur}
      className="bank-hero"
    >
      <div className="relative mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-14 lg:px-8 lg:pb-16 lg:pt-16">
        <div
          id={`campaign-panel-${current.id}`}
          role="tabpanel"
          aria-labelledby={`campaign-tab-${current.id}`}
          tabIndex={-1}
          className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12"
        >
          {/* Left: Stable H1 + Campaign Copy + Stats */}
          <div className="min-w-0 lg:col-span-6">
            <p className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#FFE082]/45 bg-[#D5B35C]/18 px-3.5 py-1.5 text-[14px] font-bold text-[#FFE082]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFE082]" />
              <span className="min-w-0">{current.badge}</span>
            </p>

            {/* Stable H1 across slides so screen readers and SEO crawlers see a deterministic heading */}
            <h1 className="mt-4 text-balance text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] sm:text-[32px] lg:text-[36px] xl:text-[40px]">
              Cầm tài sản chính chủ — Hẹn gặp &amp; giải ngân
              <span className="mt-1 block bank-gradient-text">
                Trong 15 phút
              </span>
            </h1>

            {current.campaignHighlight && (
              <p className="mt-2.5 text-[17px] font-bold leading-snug text-[#FFE082] sm:text-[18px]">
                {current.campaignHighlight}
              </p>
            )}

            <p className="mt-3.5 max-w-xl text-[16px] font-medium leading-[1.6] text-[#F8F5EE]">
              {current.description}
            </p>

            <div className="mt-7 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                data-testid="hero-quick-loan-cta"
                onClick={() =>
                  triggerQuickLoanPrefill({
                    assetCategory: current.prefillCategory,
                    appraisalMode: current.prefillMode,
                    estimatedLoanVnd: current.prefillAmountVnd,
                    modelName: '',
                  })
                }
                style={{
                  background:
                    'linear-gradient(135deg, #FFF3B0 0%, #E5B84B 52%, #C89628 100%)',
                }}
                className="bank-btn bank-focus min-h-[48px] py-2.5 cursor-pointer font-extrabold text-[#111111] shadow-[0_6px_24px_rgba(229,184,75,0.4)] hover:brightness-105"
              >
                <span>Nhận báo giá gói này</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#111111]" />
              </button>

              <a
                href={BRAND_446.hotlineTelHref}
                className="bank-btn bank-focus flex min-h-[48px] py-2.5 items-center justify-center gap-2 rounded-[12px] border-2 border-[#FFE082]/75 bg-white/10 px-5 font-extrabold text-white transition-colors duration-200 hover:border-[#FFE082] hover:bg-white/20"
              >
                <PhoneCall className="h-4 w-4 shrink-0 text-[#FF6B6B]" />
                <span>
                  Gọi{' '}
                  <span className="text-[#FFE082] tabular-nums">
                    {BRAND_446.hotlinePrimary}
                  </span>
                </span>
              </a>

              <a
                href={BRAND_446.zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="bank-btn bank-focus flex min-h-[48px] py-2.5 items-center justify-center gap-2 rounded-[12px] bg-[#0068FF] px-5 font-extrabold text-white shadow-[0_4px_16px_rgba(0,104,255,0.42)] transition-colors duration-200 hover:bg-[#0052CC]"
              >
                <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                <span>Chat Zalo</span>
              </a>
            </div>

            {/* Hero stats — zero horizontal overflow on 320px/360px/390px + transparent 30-day total cost */}
            <div className="mt-8 grid max-w-xl grid-cols-3 divide-x divide-white/25 rounded-2xl border border-white/15 bg-black/25 p-2.5 min-[380px]:p-3.5 sm:p-4 backdrop-blur-xs">
              <div className="min-w-0 pr-1.5 min-[380px]:pr-2.5 sm:pr-5">
                <p className="bank-stat on-dark whitespace-nowrap text-[17px] min-[380px]:text-[19px] min-[420px]:text-[22px] !text-[#FFE082] sm:text-[26px]">
                  15 phút
                </p>
                <p className="mt-1 text-[14px] font-semibold leading-snug text-[#F3ECE0]">
                  Giải ngân nhanh
                </p>
              </div>
              <div className="min-w-0 px-1.5 min-[380px]:px-2.5 sm:px-5">
                <p className="bank-stat on-dark whitespace-nowrap text-[17px] min-[380px]:text-[19px] min-[420px]:text-[22px] !text-white sm:text-[26px]">
                  03 phút
                </p>
                <p className="mt-1 text-[14px] font-semibold leading-snug text-[#F3ECE0]">
                  Gọi lại &amp; hẹn khách
                </p>
              </div>
              <div className="min-w-0 pl-1.5 min-[380px]:pl-2.5 sm:pl-5">
                <p className="bank-stat on-dark whitespace-nowrap text-[17px] min-[380px]:text-[19px] min-[420px]:text-[22px] !text-[#FFE082] sm:text-[26px]">
                  1,5%
                </p>
                <p className="mt-1 text-[14px] font-semibold leading-snug text-[#F3ECE0] tabular-nums">
                  Lãi/tháng (phí 3,5–4%/30 ngày)
                </p>
              </div>
            </div>
          </div>

          {/* Right: Real Photo + floating trust cards */}
          <div className="mt-2 lg:col-span-6 lg:mt-0">
            <div className="relative mx-auto max-w-[600px] pb-5 lg:max-w-none">
              <figure className="bank-photo relative aspect-[16/10] w-full bg-[var(--bank-navy-deep)] pb-16 shadow-[0_18px_40px_-14px_rgba(213,179,92,0.3)] sm:pb-20">
                <img
                  src={current.imageUrl}
                  alt={current.imageAlt}
                  width={1280}
                  height={760}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
                <div aria-hidden="true" className="bank-photo-scrim" />
                <figcaption className="absolute inset-x-0 bottom-16 px-4 pb-3 sm:bottom-20 sm:px-5 sm:pb-3.5">
                  <p className="text-[15px] font-bold leading-snug text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)] tabular-nums">
                    {current.captionDetail}
                  </p>
                </figcaption>
              </figure>

              {/* Floating bottom card — transparent interest + total 30-day cost */}
              <div className="absolute bottom-0 left-3 hidden items-center gap-3 rounded-[16px] border border-[#FFE082]/40 bg-[#181612]/95 px-4 py-3 shadow-[0_4px_24px_rgba(0,0,0,0.6)] backdrop-blur-sm sm:left-5 sm:flex">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#D5B35C]/25 text-[#FFE082]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-extrabold leading-snug text-white">
                    Lãi BLDS 18,25%/năm (~1,5%/tháng)
                  </span>
                  <span className="mt-0.5 block text-[14px] font-semibold leading-snug text-[#FFE082] tabular-nums">
                    Tổng lãi &amp; phí: 3,5–4,0%/30 ngày tùy tài sản
                  </span>
                </span>
              </div>

              {/* Single Storefront & HCMC Doorstep Badge */}
              <a
                href="#he-thong-pgd"
                className="bank-focus absolute -top-4 right-2 sm:right-4 max-w-[calc(100%-1rem)] rounded-[16px] border border-[#FFE082]/40 bg-[#181612]/95 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_4px_24px_rgba(0,0,0,0.6)] backdrop-blur-sm transition-colors hover:border-[#FFE082]"
              >
                <span className="flex items-center gap-1.5 text-sm font-bold text-[#FFE082]">
                  <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-[#FFE082]" />
                  <span className="min-w-0">
                    {BRAND_446.headquartersAddress}
                  </span>
                </span>
                <p className="mt-1 text-[14px] font-bold leading-snug text-white">
                  Hỗ trợ thẩm định tận nơi các quận TP.HCM
                </p>
              </a>
            </div>
          </div>
        </div>

        {/* Campaign Controls: Accessible Pause/Play Toggle (WCAG 2.2.2) + 3 Campaign Tabs */}
        <div className="mt-8">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#E5DEC9]">
              Chiến dịch ưu đãi nổi bật
            </span>
            <button
              type="button"
              onClick={() => setUserPaused((prev) => !prev)}
              aria-pressed={userPaused}
              aria-label={
                userPaused
                  ? 'Tiếp tục tự động chuyển chiến dịch'
                  : 'Tạm dừng tự động chuyển chiến dịch'
              }
              className="bank-focus inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/25 bg-[#262219]/95 px-3.5 py-2 text-sm font-bold text-[#FFE082] transition-colors hover:border-[#FFE082] hover:bg-[#322C20] whitespace-nowrap"
            >
              {userPaused ? (
                <>
                  <Play className="h-4 w-4 shrink-0" />
                  <span>Tiếp tục chạy</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4 shrink-0" />
                  <span>Tạm dừng</span>
                </>
              )}
            </button>
          </div>

          <div
            ref={tablistRef}
            role="tablist"
            aria-label="Chọn chiến dịch ưu đãi"
            onKeyDown={handleTablistKeyDown}
            className="grid grid-cols-1 gap-2.5 lg:grid-cols-3 lg:gap-3"
          >
            {CAMPAIGN_SLIDES.map((slide, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  id={`campaign-tab-${slide.id}`}
                  aria-selected={selected}
                  aria-controls={`campaign-panel-${slide.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveIndex(idx)}
                  className={`bank-focus flex min-h-[56px] min-w-0 cursor-pointer flex-wrap items-center justify-between gap-2.5 rounded-[16px] px-4 py-3.5 text-left transition-all duration-200 ${
                    selected
                      ? 'border-2 border-[#E5B84B] bg-white text-[#111827] shadow-[0_10px_28px_rgba(0,0,0,0.4)]'
                      : 'border border-white/25 bg-[#262219]/95 text-white hover:border-[#FFE082] hover:bg-[#322C20]'
                  }`}
                >
                  <span className="min-w-0">
                    <span
                      className={`block text-[15px] font-extrabold leading-snug ${
                        selected ? 'text-[#111827]' : 'text-white'
                      }`}
                    >
                      {slide.pillTitle}
                    </span>
                    <span
                      className={`mt-0.5 block text-[14px] font-semibold leading-snug ${
                        selected ? 'text-[#334155]' : 'text-[#E5DEC9]'
                      }`}
                    >
                      {slide.pillSub}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-[10px] px-2.5 py-1 text-[14px] font-extrabold tabular-nums ${
                      selected
                        ? 'bg-[#111827] text-[#FFE082]'
                        : 'border border-[#FFE082]/40 bg-[#D5B35C]/20 text-[#FFE082]'
                    }`}
                  >
                    Ví dụ: {formatVndShort(slide.prefillAmountVnd)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
