'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Home,
  Search,
  ShieldCheck,
  ArrowRight,
  Minus,
  Plus,
} from 'lucide-react';
import {
  AppraisalMode,
  BRAND_446,
  ValuationBrandCode,
  normalizeAssetCategory,
  type AssetCategoryCode,
  type CalculateQuoteResponseDto,
  type ValuationModelItemDto,
} from '@webcamdo/contracts';
import { getPortalCategoryMeta } from '@webcamdo/ui/portal';
import { formatVnd, formatVndShort } from '@webcamdo/ui';
import { computeDeterministicQuote } from '@/lib/portal-seed-data';
import { getPortalValuationModels, postCalculateQuote } from '@/lib/portal-api';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

interface ValuationStudioSectionProps {
  readonly initialModels: readonly ValuationModelItemDto[];
  readonly mode?: 'home' | 'directory' | undefined;
  readonly initialCategoryFilter?: AssetCategoryCode | undefined;
}

interface ScopedLiveQuote {
  readonly categoryCode: AssetCategoryCode;
  readonly response: CalculateQuoteResponseDto;
}

const BRAND_TABS: readonly {
  readonly code: ValuationBrandCode | 'ALL';
  readonly label: string;
}[] = [
  { code: 'ALL', label: 'Tất cả dòng phổ biến' },
  { code: ValuationBrandCode.OTO, label: 'Ô tô các hãng' },
  { code: ValuationBrandCode.HONDA, label: 'Xe máy các dòng' },
  { code: ValuationBrandCode.YAMAHA, label: 'Xe trả góp ngân hàng' },
  { code: ValuationBrandCode.APPLE, label: 'Điện thoại & MacBook' },
  { code: ValuationBrandCode.SONY, label: 'Máy ảnh Sony' },
  { code: ValuationBrandCode.CANON, label: 'Máy ảnh Canon' },
];

const TERM_OPTIONS = [3, 6, 9, 12] as const;

const RANGE_SLIDER_CSS = `
.bank-range { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 24px; background: transparent; cursor: pointer; }
.bank-range::-webkit-slider-runnable-track { height: 6px; border-radius: 999px; background: linear-gradient(90deg, var(--bank-cobalt) var(--bank-range-fill, 0%), var(--bank-line) var(--bank-range-fill, 0%)); }
.bank-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; margin-top: -9px; width: 24px; height: 24px; border-radius: 999px; background: #ffffff; border: 2px solid var(--bank-cobalt); box-shadow: 0 1px 2px rgba(16, 24, 40, 0.08), 0 6px 16px -6px rgba(22, 78, 202, 0.5); transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1); }
.bank-range:hover::-webkit-slider-thumb { transform: scale(1.08); }
.bank-range::-moz-range-track { height: 6px; border-radius: 999px; background: var(--bank-line); }
.bank-range::-moz-range-progress { height: 6px; border-radius: 999px; background: var(--bank-cobalt); }
.bank-range::-moz-range-thumb { width: 20px; height: 20px; border-radius: 999px; background: #ffffff; border: 2px solid var(--bank-cobalt); box-shadow: 0 1px 2px rgba(16, 24, 40, 0.08), 0 6px 16px -6px rgba(22, 78, 202, 0.5); }
@media (prefers-reduced-motion: reduce) {
  .bank-range::-webkit-slider-thumb { transition: none; }
  .bank-range:hover::-webkit-slider-thumb { transform: none; }
}
`;

function resolveInitialModel(
  models: readonly ValuationModelItemDto[],
  mode: 'home' | 'directory',
  initialCategoryFilter?: AssetCategoryCode,
): ValuationModelItemDto | undefined {
  if (initialCategoryFilter) {
    const normalizedCategory = normalizeAssetCategory(initialCategoryFilter);
    const matching = models.find(
      (m) =>
        m.categoryCode === normalizedCategory ||
        m.categoryCode === initialCategoryFilter,
    );
    if (matching) {
      return matching;
    }
  }
  if (mode === 'home') {
    return models.find((m) => m.brand === ValuationBrandCode.HONDA) ?? models[0];
  }
  return models[0];
}

export function ValuationStudioSection({
  initialModels,
  mode = 'home',
  initialCategoryFilter,
}: ValuationStudioSectionProps) {
  const [models, setModels] = useState<readonly ValuationModelItemDto[]>(initialModels);

  const initialResolvedModel = resolveInitialModel(
    initialModels,
    mode,
    initialCategoryFilter,
  );

  const [selectedBrand, setSelectedBrand] = useState<ValuationBrandCode | 'ALL'>(
    initialCategoryFilter ? 'ALL' : mode === 'home' ? ValuationBrandCode.HONDA : 'ALL',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string>(
    initialResolvedModel?.id ?? '',
  );
  const [principalNum, setPrincipalNum] = useState<number>(
    initialResolvedModel ? Number(initialResolvedModel.defaultLoanVnd) : 0,
  );
  const [termMonths, setTermMonths] = useState<number>(6);

  useEffect(() => {
    let active = true;
    void getPortalValuationModels()
      .then((live) => {
        if (active && live.length > 0) {
          setModels(live);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!initialCategoryFilter) {
      return;
    }
    const normalizedCategory = normalizeAssetCategory(initialCategoryFilter);
    const matching = models.find(
      (m) =>
        m.categoryCode === normalizedCategory ||
        m.categoryCode === initialCategoryFilter,
    );
    if (matching) {
      setSelectedBrand('ALL');
      setSelectedModelId(matching.id);
      setPrincipalNum(Number(matching.defaultLoanVnd));
    }
  }, [initialCategoryFilter, models]);

  const filteredModels = useMemo(() => {
    return models.filter((item) => {
      const brandOk = selectedBrand === 'ALL' || item.brand === selectedBrand;
      const query = searchQuery.trim().toLowerCase();
      const meta = getPortalCategoryMeta(item.categoryCode);
      const queryOk =
        query.length === 0 ||
        item.name.toLowerCase().includes(query) ||
        meta.shortLabel.toLowerCase().includes(query) ||
        meta.fullTitle.toLowerCase().includes(query);
      return brandOk && queryOk;
    });
  }, [models, selectedBrand, searchQuery]);

  const defaultModel = models[0];
  const activeModel =
    models.find((m) => m.id === selectedModelId) ??
    filteredModels[0] ??
    defaultModel;

  const minLoan = activeModel ? Number(activeModel.minLoanVnd) : 0;
  const maxLoan = activeModel ? Number(activeModel.maxLoanVnd) : 0;
  const stepLoan = activeModel
    ? Math.max(500_000, Number(activeModel.stepVnd))
    : 500_000;

  // Reset principal and clear stale liveQuote whenever activeModel changes
  const [liveQuote, setLiveQuote] = useState<ScopedLiveQuote | null>(null);

  useEffect(() => {
    if (activeModel) {
      setPrincipalNum(Number(activeModel.defaultLoanVnd));
      setLiveQuote(null);
    }
  }, [activeModel?.id]);

  const clampedPrincipal = activeModel
    ? Math.min(maxLoan, Math.max(minLoan, principalNum))
    : 0;
  const principalVndStr = String(Math.round(clampedPrincipal));
  const activeCategory = activeModel?.categoryCode;

  const localQuote = useMemo(
    () =>
      activeModel
        ? computeDeterministicQuote({
            principalVnd: principalVndStr,
            termMonths,
            categoryCode: activeModel.categoryCode,
          })
        : null,
    [principalVndStr, termMonths, activeModel],
  );

  useEffect(() => {
    if (!activeCategory) {
      return;
    }
    let cancelled = false;
    const debounce = window.setTimeout(() => {
      void postCalculateQuote({
        principalVnd: principalVndStr,
        termMonths,
        categoryCode: activeCategory,
      })
        .then((res) => {
          if (!cancelled) {
            setLiveQuote({ categoryCode: activeCategory, response: res });
          }
        })
        .catch(() => {});
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
    };
  }, [principalVndStr, termMonths, activeCategory]);

  function handleSelectModel(model: ValuationModelItemDto) {
    setSelectedModelId(model.id);
    setPrincipalNum(Number(model.defaultLoanVnd));
    setLiveQuote(null);
  }

  function handleBrandSwitch(brand: ValuationBrandCode | 'ALL') {
    setSelectedBrand(brand);
    const firstMatch =
      brand === 'ALL' ? models[0] : models.find((m) => m.brand === brand);
    if (firstMatch) {
      handleSelectModel(firstMatch);
    }
  }

  const visibleBrandTabs =
    mode === 'home' ? BRAND_TABS.filter((b) => b.code !== 'ALL') : BRAND_TABS;
  const displayedModels =
    mode === 'home' ? filteredModels.slice(0, 4) : filteredModels;

  const sectionClassName =
    mode === 'directory'
      ? 'scroll-mt-28 xl:scroll-mt-44 py-10 sm:py-14'
      : 'scroll-mt-28 xl:scroll-mt-44 bg-[var(--cd-cream)] border-y border-[var(--bank-line)] py-14 sm:py-16';

  if (!activeModel || !localQuote) {
    return (
      <ScrollReveal>
        <section id="dinh-gia-truc-tuyen" className={sectionClassName}>
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="bank-card mx-auto max-w-2xl p-8 text-center sm:p-10">
              <span className="bank-kicker-gold">Định giá trực tuyến</span>
              <h2 className="mt-3 text-[22px] sm:text-2xl font-bold leading-snug text-[var(--bank-navy-ink)]">
                Danh mục định giá đang được cập nhật
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-[#4F566B]">
                {BRAND_446.brandName} nhận thẩm định hầu hết các dòng ô tô, xe máy, điện thoại,
                laptop và máy ảnh chính hãng. Quý khách vui lòng liên hệ hotline{' '}
                <a
                  href={BRAND_446.hotlineTelHref}
                  className="whitespace-nowrap font-bold text-[var(--bank-navy)] hover:text-[var(--bank-cobalt)] tabular-nums"
                >
                  {BRAND_446.hotlinePrimary}
                </a>{' '}
                để được báo giá chính xác ngay.
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>
    );
  }

  // Guard liveQuote by categoryCode + principalVnd + termMonths
  const quote =
    liveQuote &&
    liveQuote.categoryCode === activeModel.categoryCode &&
    liveQuote.response.principalVnd === principalVndStr &&
    liveQuote.response.termMonths === termMonths
      ? liveQuote.response
      : localQuote;

  // Integer BigInt math for N-month term total charges & total payoff
  const termCyclesBig = BigInt(termMonths);
  const monthlyChargeBig = BigInt(quote.monthlyTotalChargeVnd);
  const principalBig = BigInt(quote.principalVnd);
  const termTotalChargeVnd = (monthlyChargeBig * termCyclesBig).toString();
  const termTotalPayoffVnd = (principalBig + monthlyChargeBig * termCyclesBig).toString();

  const rangeFillPct =
    maxLoan > minLoan
      ? Math.min(100, Math.max(0, ((clampedPrincipal - minLoan) / (maxLoan - minLoan)) * 100))
      : 100;
  const rangeSliderStyle = {
    '--bank-range-fill': `${rangeFillPct}%`,
  } as CSSProperties;

  return (
    <section id="dinh-gia-truc-tuyen" className={sectionClassName}>
      <style>{RANGE_SLIDER_CSS}</style>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          {mode === 'home' ? (
            <>
              <div className="min-w-0">
                <span className="bank-kicker-gold">
                  Định giá tới 85% giá trị tài sản • Tách bạch lãi &amp; phí
                </span>
                <h2 className="mt-2 text-[26px] sm:text-[30px] font-extrabold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)]">
                  Định giá tài sản theo hãng &amp; Bảng tính lãi minh bạch
                </h2>
                <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-[#4F566B] sm:text-base">
                  Chọn dòng xe hoặc thiết bị để xem ngay khung hạn mức giải ngân và phiếu tạm tính chi phí theo kỳ hạn 3–12 tháng.
                </p>
              </div>
              <Link
                href="/dinh-gia"
                className="bank-focus inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-2 text-[15px] font-bold text-[var(--bank-cobalt)] transition-colors duration-150 hover:text-[var(--bank-navy)]"
              >
                <span>Mở bảng định giá đầy đủ</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <span className="bank-kicker-gold">Danh mục nhận cầm cố</span>
                <h2 className="mt-2 text-[24px] sm:text-[26px] font-bold leading-snug tracking-[-0.015em] text-[var(--bank-navy-ink)]">
                  Dòng tài sản nhận cầm cố &amp; Khung giải ngân
                </h2>
                <p className="mt-1.5 text-[15px] text-[#4F566B]">
                  Nhấn vào từng mẫu tài sản bên trái để cập nhật phiếu tính khoản vay bên phải.
                </p>
              </div>
              <div className="relative w-full lg:w-96">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A94A6]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm Xe máy, Xe trả góp ngân hàng, CX-5, iPhone 16, MacBook..."
                  aria-label="Tìm dòng tài sản nhận cầm cố"
                  className="bank-focus min-h-[48px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-white py-2.5 pl-10 pr-3.5 text-[15px] text-[#0F172A] transition-colors duration-150 placeholder:text-[#8A94A6] focus:border-[var(--bank-cobalt)]"
                />
              </div>
            </>
          )}
        </div>

        {/* Brand Filter Tabs */}
        <div
          className="mt-5 flex flex-wrap gap-2"
          role="group"
          aria-label="Lọc dòng tài sản theo hãng"
        >
          {visibleBrandTabs.map((tab) => {
            const active = selectedBrand === tab.code;
            return (
              <button
                key={tab.code}
                type="button"
                onClick={() => handleBrandSwitch(tab.code)}
                aria-pressed={active}
                className={`bank-btn bank-focus whitespace-nowrap ${
                  active ? 'bank-btn-primary' : 'bank-btn-ghost'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Main 12-Col Grid: Left Retail Model Catalog + Right Banking Loan Slip */}
        <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start xl:gap-7">
          {/* Left 7 Columns: Retail Catalog Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            {displayedModels.map((model) => {
              const selected = model.id === activeModel.id;
              const categoryMeta = getPortalCategoryMeta(model.categoryCode);
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => handleSelectModel(model)}
                  aria-pressed={selected}
                  className={`bank-card bank-card-lift bank-focus group flex h-full flex-col p-3 text-left ${
                    selected
                      ? 'outline-2 -outline-offset-2 outline-[var(--bank-cobalt)]'
                      : ''
                  }`}
                >
                  <div className="bank-photo aspect-[16/10] w-full">
                    <img
                      src={model.imageUrl}
                      alt={model.name}
                      width={880}
                      height={660}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-3.5 sm:px-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="min-w-0 text-[14px] font-semibold leading-snug text-[#4F566B]">
                        {categoryMeta.shortLabel} • {model.badgeLabel.replace(/cà vẹt/g, 'cà\u00A0vẹt')}
                      </span>
                      {selected && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[14px] font-bold text-[var(--bank-cobalt)]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>Đang chọn</span>
                        </span>
                      )}
                    </div>
                    <span className="mt-1.5 block min-w-0 text-[17px] font-bold leading-snug text-[var(--bank-navy-ink)] transition-colors duration-150 group-hover:text-[var(--bank-navy)]">
                      {model.name}
                    </span>

                    <div className="min-h-[14px] flex-1" aria-hidden="true" />

                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-dashed border-[var(--bank-line-strong)] pt-3 tabular-nums">
                      <span className="text-[14px] font-medium text-[#4F566B]">
                        Khung giải ngân
                      </span>
                      <strong className="whitespace-nowrap text-[15px] font-semibold text-[var(--bank-navy-ink)]">
                        {formatVndShort(model.minLoanVnd)} –{' '}
                        {formatVndShort(model.maxLoanVnd)}
                      </strong>
                    </div>
                  </div>
                </button>
              );
            })}

            {displayedModels.length === 0 && (
              <div className="bank-card sm:col-span-2 p-8 text-center">
                <p className="text-lg font-bold text-[var(--bank-navy-ink)]">
                  Không tìm thấy dòng tài sản khớp từ khóa &ldquo;{searchQuery}&rdquo;
                </p>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#4F566B]">
                  Hệ thống nhận thẩm định hầu hết các dòng ô tô, xe máy (kể cả xe đang trả góp ngân
                  hàng hoặc thiếu giấy tờ), điện thoại, laptop và máy ảnh. Quý khách vui lòng để lại
                  số điện thoại để chuyên viên báo giá chính xác.
                </p>
              </div>
            )}
          </div>

          {/* Right 5 Columns: Banking Loan Slip */}
          <div className="min-w-0 lg:col-span-5 lg:sticky lg:top-[120px] xl:top-[184px]">
            <div className="bank-card p-5 sm:p-6">
              <div className="pb-4">
                <span className="bank-kicker-gold">Phiếu tạm tính khoản cầm</span>
                <h3 className="mt-2 text-[19px] sm:text-xl font-extrabold leading-snug text-[var(--bank-navy-ink)]">
                  Bảng tính khoản vay minh bạch
                </h3>
                <p className="mt-1 text-[14px] font-semibold leading-snug text-[#334155]">
                  Tài sản: <span className="text-[var(--bank-navy)]">{activeModel.name}</span>
                </p>
              </div>

              {/* Result readout: principal + monthly + selected N-month term summary */}
              <div className="rounded-[16px] border border-[#D4A843]/40 bg-[linear-gradient(145deg,rgba(254,243,199,0.55)_0%,rgba(245,232,199,0.35)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_6px_16px_-4px_rgba(139,94,0,0.12)] sm:p-5">
                <span className="block text-[14px] font-semibold text-[#334155]">
                  Số tiền giải ngân dự kiến
                </span>
                <div className="bank-stat mt-1 whitespace-nowrap text-[32px] sm:text-[36px]">
                  {formatVnd(clampedPrincipal)}
                </div>
                <p className="mt-1.5 text-[14px] leading-relaxed text-[#4F566B] tabular-nums">
                  Lãi dự kiến/tháng:{' '}
                  <strong className="whitespace-nowrap font-bold text-[var(--bank-navy)]">
                    {formatVnd(quote.monthlyStatutoryInterestVnd)}
                  </strong>
                  <span className="mx-1.5" aria-hidden="true">•</span>
                  Tổng lãi &amp; phí 30 ngày:{' '}
                  <strong
                    className="bank-stat whitespace-nowrap text-[20px] sm:text-[22px]"
                    style={{ color: 'var(--bank-navy)' }}
                  >
                    {formatVnd(quote.monthlyTotalChargeVnd)}
                  </strong>
                </p>
              </div>

              {/* Loan Amount Slider + Step Controls */}
              <div className="mt-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <label
                    htmlFor="valuation-amount-range"
                    className="text-[14px] font-bold text-[#334155]"
                  >
                    Điều chỉnh hạn mức giải ngân
                  </label>
                  <span className="whitespace-nowrap text-[15px] font-extrabold text-[var(--bank-navy)] tabular-nums">
                    {formatVnd(clampedPrincipal)}
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Giảm hạn mức vay"
                    onClick={() =>
                      setPrincipalNum((prev) => Math.max(minLoan, prev - stepLoan))
                    }
                    className="bank-btn bank-btn-ghost bank-focus min-h-[44px] min-w-[44px] w-11 shrink-0 !p-0"
                  >
                    <Minus className="h-4 w-4 shrink-0" />
                  </button>

                  <input
                    id="valuation-amount-range"
                    type="range"
                    min={minLoan}
                    max={maxLoan}
                    step={stepLoan}
                    value={clampedPrincipal}
                    onChange={(e) => setPrincipalNum(Number(e.target.value))}
                    aria-valuetext={formatVnd(clampedPrincipal)}
                    style={rangeSliderStyle}
                    className="bank-range bank-focus h-6 w-full"
                  />

                  <button
                    type="button"
                    aria-label="Tăng hạn mức vay"
                    onClick={() =>
                      setPrincipalNum((prev) => Math.min(maxLoan, prev + stepLoan))
                    }
                    className="bank-btn bank-btn-ghost bank-focus min-h-[44px] min-w-[44px] w-11 shrink-0 !p-0"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                  </button>
                </div>

                <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[14px] font-medium text-[#4F566B] tabular-nums">
                  <span className="whitespace-nowrap">Tối thiểu: {formatVnd(minLoan)}</span>
                  <span className="whitespace-nowrap">Tối đa: {formatVnd(maxLoan)}</span>
                </div>
              </div>

              {/* 3–12 Month Segmented Term Control */}
              <div className="mt-5 border-t border-[var(--bank-line)] pt-4">
                <span className="mb-2 block text-[14px] font-bold text-[#334155]">
                  Kỳ hạn hợp đồng (tối thiểu 03 tháng)
                </span>
                <div className="grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
                  {TERM_OPTIONS.map((months) => {
                    const active = termMonths === months;
                    return (
                      <button
                        key={months}
                        type="button"
                        onClick={() => setTermMonths(months)}
                        aria-pressed={active}
                        className={`bank-focus min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl px-2 py-2 text-[14px] font-bold transition-colors duration-150 sm:text-[15px] ${
                          active
                            ? 'bg-[var(--bank-navy)] text-white shadow-[var(--shadow-btn)]'
                            : 'border border-[var(--bank-line-strong)] bg-white text-[#334155] hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-navy)]'
                        }`}
                      >
                        {months} tháng
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accounting Hairline Rows + Term Totals */}
              <div className="mt-4 text-sm tabular-nums sm:text-[15px]">
                <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[var(--bank-line-strong)] py-2.5">
                  <span className="min-w-0 text-[#334155]">
                    Lãi trong hạn ({quote.annualStatutoryRatePct.toFixed(2).replace('.', ',')}%/năm
                    &le;&nbsp;20% BLDS)
                  </span>
                  <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                    {formatVnd(quote.monthlyStatutoryInterestVnd)}
                  </strong>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[var(--bank-line-strong)] py-2.5">
                  <span className="min-w-0 text-[#334155]">
                    Phí thẩm định điều kiện vay (30 ngày)
                  </span>
                  <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                    {formatVnd(quote.monthlyAppraisalFeeVnd)}
                  </strong>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[var(--bank-line-strong)] py-2.5">
                  <span className="min-w-0 text-[#334155]">
                    Phí quản lý &amp; bảo quản niêm phong (30 ngày)
                  </span>
                  <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                    {formatVnd(quote.monthlyStorageFeeVnd)}
                  </strong>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-t-2 border-[var(--bank-navy)] pt-3.5 pb-2">
                  <span className="min-w-0 font-bold text-[var(--bank-navy)]">
                    Tổng lãi &amp; phí dự kiến / 30 ngày
                  </span>
                  <strong className="shrink-0 whitespace-nowrap text-xl font-extrabold tracking-[-0.02em] text-[var(--bank-red)] sm:text-[22px]">
                    {formatVnd(quote.monthlyTotalChargeVnd)}
                  </strong>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-t border-dashed border-[var(--bank-line-strong)] py-2.5">
                  <span className="min-w-0 font-semibold text-[#334155]">
                    Tổng lãi &amp; phí trọn {termMonths} tháng ({termMonths} kỳ)
                  </span>
                  <strong
                    data-testid="valuation-term-total-charge"
                    className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]"
                  >
                    {formatVnd(termTotalChargeVnd)}
                  </strong>
                </div>

                <div className="flex items-baseline justify-between gap-3 border-t border-dashed border-[var(--bank-line-strong)] pt-2.5 pb-1">
                  <span className="min-w-0 font-bold text-[#0F172A]">
                    Tổng gốc + lãi &amp; phí ({termMonths} tháng)
                  </span>
                  <strong
                    data-testid="valuation-term-total-payoff"
                    className="shrink-0 whitespace-nowrap text-base font-extrabold text-[var(--bank-navy-ink)] sm:text-lg"
                  >
                    {formatVnd(termTotalPayoffVnd)}
                  </strong>
                </div>
              </div>

              <p className="mt-3 flex items-start gap-2 text-sm font-medium tabular-nums text-[#334155]">
                <Home className="mt-0.5 h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                <span>
                  Quý khách để lại SĐT — chuyên viên liên hệ tư vấn trong 3 phút &amp; hẹn thẩm định tận nơi linh hoạt.
                </span>
              </p>

              {/* Primary Red CTA Button */}
              <button
                type="button"
                onClick={() =>
                  triggerQuickLoanPrefill({
                    assetCategory: activeModel.categoryCode,
                    appraisalMode: quote.doorstepEligible
                      ? AppraisalMode.DOORSTEP
                      : AppraisalMode.AT_BRANCH,
                    estimatedLoanVnd: quote.principalVnd,
                    modelName: activeModel.name,
                    forceModal: mode === 'directory',
                  })
                }
                className="bank-btn bank-btn-accent bank-focus mt-4 min-h-[48px] py-2.5 w-full"
              >
                <span>Nhận giải ngân theo mức này</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>

              <p className="mt-3 flex items-start gap-2 border-t border-[var(--bank-line)] pt-3 text-sm tabular-nums text-[#4F566B]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                <span>
                  Trả gốc từng phần hoặc tất toán sớm bất kỳ lúc nào (phí phạt{' '}
                  <strong className="whitespace-nowrap font-bold text-[#15803D]">
                    {formatVnd(quote.earlyRedemptionPenaltyVnd)}
                  </strong>
                  ).
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
