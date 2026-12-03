'use client';

import { useState, useRef, useEffect, type PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronDown,
  PhoneCall,
  MessageCircle,
  QrCode,
  MapPin,
  Menu,
  X,
  ArrowRight,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { AssetCategoryCode, BRAND_446 } from '@webcamdo/contracts';
import { PORTAL_ASSET_CATEGORY_META } from '@webcamdo/ui/portal';
import { BrandShieldLogo } from './BrandShieldLogo';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';
import { getStudioAssetConfig } from '@/lib/studio-asset-catalog';

const ORDERED_CATEGORIES: readonly AssetCategoryCode[] = [
  AssetCategoryCode.CAR,
  AssetCategoryCode.MOTORBIKE,
  AssetCategoryCode.PHONE,
  AssetCategoryCode.LAPTOP,
  AssetCategoryCode.CAMERA,
];

const desktopNavBase =
  'portal-nav-pill bank-focus inline-flex min-h-[44px] items-center rounded-full px-4 text-[14.5px] font-extrabold leading-snug tracking-[0.01em] whitespace-nowrap';

function navPillClass(active: boolean): string {
  return `${desktopNavBase} ${active ? 'is-active' : 'is-idle'}`;
}

export function PortalHeader() {
  const pathname = usePathname();
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const megaContainerRef = useRef<HTMLDivElement>(null);
  const openedByHoverTsRef = useRef<number>(0);

  useEffect(() => {
    setMegaOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        megaContainerRef.current &&
        event.target instanceof Node &&
        !megaContainerRef.current.contains(event.target)
      ) {
        setMegaOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMegaOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const handleMegaPointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      if (!megaOpen) {
        openedByHoverTsRef.current = Date.now();
        setMegaOpen(true);
      }
    }
  };

  const handleMegaPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      setMegaOpen(false);
    }
  };

  const handleMegaButtonClick = () => {
    if (megaOpen && Date.now() - openedByHoverTsRef.current < 450) {
      return;
    }
    setMegaOpen((prev) => !prev);
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-shadow duration-200 ${
        scrolled ? 'shadow-lg' : ''
      }`}
    >
      {/* Tier 0: Top bar — white background, gold trust accents, WCAG AA red hotline */}
      <div
        data-testid="portal-top-substrip"
        className="bg-white border-b border-[#E8E0CC]"
      >
        <div className="mx-auto flex min-h-[44px] max-w-7xl items-center justify-between gap-2 min-[360px]:gap-3 px-2.5 min-[360px]:px-3.5 sm:px-6 lg:px-8">
          {/* Hotline — WCAG AA red (#C2342B) */}
          <a
            href={BRAND_446.hotlineTelHref}
            className="bank-focus inline-flex min-h-[44px] min-w-0 items-center gap-1.5 text-sm font-semibold text-[#334155] transition-colors duration-150 hover:text-[#C2342B] whitespace-nowrap"
          >
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C2342B]">
              <PhoneCall className="h-3 w-3 text-white" />
            </span>
            <span>
              <span className="hidden min-[360px]:inline text-[#334155]">Hotline:&nbsp;</span>
              <span className="font-extrabold tracking-tight text-[#C2342B] vnd-num">
                {BRAND_446.hotlinePrimary}
              </span>
            </span>
          </a>

          {/* Center Trust Tagline (Desktop xl+) */}
          <div className="hidden min-w-0 xl:flex items-center gap-2 text-sm font-semibold text-[#334155]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#8B5E00]" />
            <span className="truncate">
              Hợp đồng minh bạch •{' '}
              <strong className="font-extrabold text-[#111827] tabular-nums">
                Định giá tới 85% • Lãi ≤ 20%/năm (tổng phí 3,5–4%/30 ngày)
              </strong>
            </span>
          </div>

          <Link
            href="/tra-cuu"
            onClick={() => setMobileMenuOpen(false)}
            className="bank-focus inline-flex min-h-[44px] shrink-0 items-center gap-1.5 text-sm font-bold text-[#1F2937] transition-colors duration-150 hover:text-[#C2342B] whitespace-nowrap"
          >
            <QrCode className="h-3.5 w-3.5 shrink-0 text-[#8B5E00]" />
            <span>
              Tra cứu
              <span className="hidden min-[360px]:inline"> hợp đồng</span>
            </span>
          </Link>
        </div>
      </div>

      {/* Tier 1: Main white bar — Logo + Desktop CTA + Mobile toggle */}
      <div className="bg-white">
        <div className="mx-auto flex h-[66px] sm:h-[74px] max-w-7xl items-center justify-between gap-1.5 min-[400px]:gap-3 px-2.5 min-[380px]:px-3.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="bank-focus min-w-0 shrink-0 rounded-lg"
            aria-label={`Trang chủ ${BRAND_446.brandName}`}
          >
            <BrandShieldLogo compact />
          </Link>

          {/* Right Utility Actions & Primary CTA */}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 min-[400px]:gap-2 sm:gap-3">
            {/* Mobile/Tablet Primary Action — fits 360px cleanly alongside compact logo & 44px hamburger */}
            <span className="hidden min-[360px]:inline-flex xl:hidden shrink-0">
              <button
                type="button"
                onClick={() => triggerQuickLoanPrefill({ forceModal: true })}
                className="bank-btn bank-btn-accent bank-focus whitespace-nowrap !px-2.5 min-[380px]:!px-3.5 min-[400px]:!px-5 !text-[14px] min-[400px]:!text-[15px]"
              >
                <span>Cầm đồ ngay</span>
              </button>
            </span>

            {/* Desktop Primary CTA — WCAG AA darkened red (#C2342B) with offset double-border */}
            <span className="hidden xl:inline-flex shrink-0">
              <button
                type="button"
                onClick={() => triggerQuickLoanPrefill({ forceModal: true })}
                className="bank-focus cta-double-border whitespace-nowrap inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#C2342B] px-5 py-2 text-[15px] font-bold text-white transition-colors hover:bg-[#A62820] cursor-pointer"
              >
                <span>Đăng ký cầm đồ ngay</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </span>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="portal-mobile-drawer"
              aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
              className="bank-focus inline-flex xl:hidden min-h-[44px] min-w-[44px] h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#E8E0CC] bg-white text-[#1a1a1a] transition-colors duration-150 hover:bg-[#FBF7EE]"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5 shrink-0" />
              ) : (
                <Menu className="h-5 w-5 shrink-0" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Tier 2: Obsidian Metallic 3D Navigation Bar — desktop only */}
      <div className="portal-nav-bar hidden xl:block">
        <div className="mx-auto flex min-h-[58px] max-w-7xl items-center justify-between gap-3 px-3.5 py-1.5 sm:px-6 lg:px-8">
          <nav
            aria-label="Điều hướng dịch vụ chính"
            className="flex min-w-0 items-center gap-2"
          >
            <Link
              href="/"
              className={navPillClass(isActive('/') && pathname === '/')}
            >
              Trang chủ
            </Link>

            {/* Mega-Menu Trigger */}
            <div
              ref={megaContainerRef}
              className="relative"
              onPointerEnter={handleMegaPointerEnter}
              onPointerLeave={handleMegaPointerLeave}
            >
              <button
                type="button"
                onClick={handleMegaButtonClick}
                aria-expanded={megaOpen}
                aria-controls="mega-menu-panel"
                className={`${navPillClass(megaOpen)} cursor-pointer gap-1.5`}
              >
                <span>Dịch vụ cầm đồ</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                    megaOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {megaOpen && (
                <div
                  id="mega-menu-panel"
                  className="absolute left-0 top-full z-50 w-[740px] pt-2 text-[#1a1a1a]"
                >
                  <div className="bank-reveal rounded-[20px] border border-[#E8E0CC] bg-white p-5 shadow-[var(--shadow-pop)]">
                    <div className="grid grid-cols-2 gap-2.5">
                      {ORDERED_CATEGORIES.map((code) => {
                        const meta = PORTAL_ASSET_CATEGORY_META[code];
                        const studioCfg = getStudioAssetConfig(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => {
                              setMegaOpen(false);
                              triggerQuickLoanPrefill({
                                assetCategory: code,
                                appraisalMode: studioCfg.defaultMode,
                                estimatedLoanVnd: studioCfg.defaultLoanVnd,
                                modelName: '',
                                forceModal: true,
                              });
                            }}
                            className="bank-focus group flex min-h-[44px] cursor-pointer items-center gap-3.5 rounded-xl border border-transparent p-2.5 text-left transition-colors duration-150 hover:border-[#E8E0CC] hover:bg-[#FBF7EE]"
                          >
                            <span className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E8E0CC] bg-white p-1">
                              <img
                                src={studioCfg.studioImageUrl}
                                alt={studioCfg.cardTitle}
                                width={96}
                                height={72}
                                loading="lazy"
                                decoding="async"
                                className="max-h-full max-w-full object-contain"
                              />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[15px] font-bold text-[#1a1a1a] transition-colors group-hover:text-[#b8922d]">
                                {studioCfg.cardTitle}
                              </span>
                              <span className="mt-0.5 block text-sm text-[#6B5C3A] tabular-nums">
                                {meta.highlightTag}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                      <Link
                        href="/thanh-ly"
                        onClick={() => setMegaOpen(false)}
                        className="bank-focus group flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-dashed border-[#D5B35C] bg-[#FBF7EE]/60 px-4 py-3 transition-colors duration-150 hover:border-[#b8922d] hover:bg-[#FBF7EE]"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-bold text-[#1a1a1a] transition-colors group-hover:text-[#b8922d]">
                            Kho hàng thanh lý chính hãng
                          </span>
                          <span className="mt-0.5 block text-sm text-[#6B5C3A] tabular-nums">
                            Đã kiểm định đa điểm • Đặt giữ miễn phí 15 phút
                          </span>
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#C2342B]" />
                      </Link>
                    </div>

                    {/* Clean Hairline Footer */}
                    <div className="mt-3.5 flex items-center justify-between gap-4 border-t border-[#E8E0CC] pt-3.5">
                      <div className="flex min-w-0 items-center gap-2 text-sm text-[#6B5C3A]">
                        <Clock className="h-4 w-4 shrink-0 text-[#D5B35C]" />
                        <span>
                          Để lại SĐT — Chuyên viên gọi lại trong{' '}
                          <strong className="text-[#1a1a1a] vnd-num whitespace-nowrap">
                            03 phút
                          </strong>{' '}
                          &amp; hẹn gặp tận nơi linh hoạt
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMegaOpen(false);
                          triggerQuickLoanPrefill({ forceModal: true });
                        }}
                        className="bank-focus inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold text-[#C2342B] transition-colors hover:bg-red-50 hover:text-[#9E241C] whitespace-nowrap"
                      >
                        <span>Gửi SĐT ngay</span>
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <Link
              href="/dinh-gia"
              className={navPillClass(isActive('/dinh-gia'))}
            >
              Định giá tài sản
            </Link>

            <Link
              href="/thanh-ly"
              className={navPillClass(isActive('/thanh-ly'))}
            >
              Hàng thanh lý
            </Link>

            <Link
              href="/tra-cuu"
              className={navPillClass(isActive('/tra-cuu'))}
            >
              Tra cứu hợp đồng
            </Link>

            <Link
              href="/#he-thong-pgd"
              className={navPillClass(false)}
            >
              Địa chỉ &amp; Tận nơi SG
            </Link>
          </nav>

          {/* Zalo + Hotline badges on the right */}
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={BRAND_446.zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bank-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#0068FF] px-3.5 text-[14.5px] font-extrabold text-white shadow-[0_4px_14px_rgba(0,104,255,0.4)] transition-colors hover:bg-[#0052CC] whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
              <span>Zalo</span>
            </a>
            <a
              href={BRAND_446.hotlineTelHref}
              className="portal-nav-hotline bank-focus inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-[14.5px] font-extrabold whitespace-nowrap"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C2342B] text-white shadow-[0_0_10px_rgba(194,52,43,0.6)]">
                <PhoneCall className="h-3.5 w-3.5 shrink-0" />
              </span>
              <span className="vnd-num tracking-tight">{BRAND_446.hotlinePrimary}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Mobile Drawer (< xl) — pb-24 clears FloatingConversionDock */}
      {mobileMenuOpen && (
        <div
          id="portal-mobile-drawer"
          className="xl:hidden max-h-[calc(100dvh-112px)] overflow-y-auto border-b border-[#E8E0CC] bg-white px-4 pt-4 pb-24 shadow-lg"
        >
          <div className="mx-auto max-w-7xl space-y-3">
            <div
              className="rounded-xl p-3 mb-1"
              style={{ background: 'linear-gradient(45deg,#F1E0AE,#D5B35C)' }}
            >
              <button
                type="button"
                onClick={() => {
                  if (document.activeElement instanceof HTMLElement) {
                    document.activeElement.blur();
                  }
                  setMobileMenuOpen(false);
                  triggerQuickLoanPrefill({ forceModal: true });
                }}
                className="bank-focus w-full inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-[15px] font-bold text-black transition-opacity hover:opacity-90"
                style={{ background: 'rgba(0,0,0,0.12)' }}
              >
                <span>Đăng ký định giá ngay</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <Link
                href="/dinh-gia"
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus flex min-h-[46px] items-center justify-between rounded-xl px-3.5 py-2.5 text-[15px] font-semibold text-[#1a1a1a] transition-colors hover:bg-[#FBF7EE]"
              >
                <span>Định giá tài sản trực tuyến</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#1a1a1a]" />
              </Link>
              <Link
                href="/tra-cuu"
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus flex min-h-[46px] items-center justify-between rounded-xl border border-[#E8E0CC] bg-[#FBF7EE] px-3.5 py-2.5 text-[15px] font-bold text-[#1a1a1a]"
              >
                <span className="inline-flex items-center gap-2">
                  <QrCode className="h-4 w-4 shrink-0 text-[#C2342B]" />
                  Tra cứu hợp đồng &amp; dư nợ
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/#he-thong-pgd"
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus flex min-h-[46px] items-center justify-between rounded-xl px-3.5 py-2.5 text-[15px] font-semibold text-[#1a1a1a] transition-colors hover:bg-[#FBF7EE]"
              >
                <span className="inline-flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#8B5E00]" />
                  Địa chỉ cửa hàng &amp; Tận nơi SG
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#6B5C3A]" />
              </Link>
              <Link
                href="/thanh-ly"
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus flex min-h-[46px] items-center justify-between rounded-xl px-3.5 py-2.5 text-[15px] font-semibold text-[#1a1a1a] transition-colors hover:bg-[#FBF7EE]"
              >
                <span>Hàng thanh lý chính hãng</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#1a1a1a]" />
              </Link>
            </div>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 border-t border-[#E8E0CC] pt-3 sm:grid-cols-3">
              {ORDERED_CATEGORIES.map((code) => {
                const studioCfg = getStudioAssetConfig(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      if (document.activeElement instanceof HTMLElement) {
                        document.activeElement.blur();
                      }
                      setMobileMenuOpen(false);
                      triggerQuickLoanPrefill({
                        assetCategory: code,
                        appraisalMode: studioCfg.defaultMode,
                        estimatedLoanVnd: studioCfg.defaultLoanVnd,
                        modelName: '',
                        forceModal: true,
                      });
                    }}
                    className="bank-focus flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-xl border border-[#E8E0CC] bg-white px-3 py-2 text-left text-sm font-bold text-[#1a1a1a] transition-colors hover:border-[#D5B35C] hover:text-[#b8922d]"
                  >
                    <span className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E8E0CC] bg-white p-0.5">
                      <img
                        src={studioCfg.studioImageUrl}
                        alt={studioCfg.cardTitle}
                        width={56}
                        height={42}
                        loading="lazy"
                        decoding="async"
                        className="max-h-full max-w-full object-contain"
                      />
                    </span>
                    <span className="min-w-0">{studioCfg.cardTitle}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 border-t border-[#E8E0CC] pt-3">
              <a
                href={BRAND_446.hotlineTelHref}
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#C2342B] px-3 py-2 text-sm font-extrabold text-white transition-colors hover:bg-[#A62820] vnd-num whitespace-nowrap"
              >
                <PhoneCall className="h-4 w-4 shrink-0" />
                <span>{BRAND_446.hotlinePrimary}</span>
              </a>
              <a
                href={BRAND_446.zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="bank-focus inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#0068FF] px-3 py-2 text-sm font-extrabold text-white transition-colors hover:bg-[#0052CC] whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                <span>Chat Zalo</span>
              </a>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .cta-double-border {
          position: relative;
        }
        .cta-double-border::before {
          content: '';
          position: absolute;
          inset: 0;
          border: 2px solid rgba(255,255,255,0.6);
          border-radius: inherit;
          transform: translate(-5px, -5px);
          pointer-events: none;
        }
        .portal-nav-bar {
          background:
            radial-gradient(50% 120% at 20% 0%, rgba(212, 168, 67, 0.16) 0%, transparent 70%),
            linear-gradient(180deg, #221E17 0%, #12100C 52%, #1B1812 100%);
          border-top: 1px solid rgba(212, 168, 67, 0.42);
          border-bottom: 1px solid rgba(212, 168, 67, 0.38);
          box-shadow:
            0 1px 0 rgba(255, 243, 176, 0.16) inset,
            0 12px 28px -6px rgba(0, 0, 0, 0.55);
        }
        .portal-nav-pill {
          position: relative;
          transition:
            transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
            box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1),
            background 200ms ease-out,
            border-color 200ms ease-out,
            color 200ms ease-out;
        }
        .portal-nav-pill.is-active {
          background: linear-gradient(180deg, #FFF5C0 0%, #E7BC52 50%, #C89628 100%);
          color: #111111;
          border: 1px solid rgba(255, 245, 192, 0.92);
          box-shadow:
            0 1px 1px rgba(255, 255, 255, 0.85) inset,
            0 -1px 1px rgba(120, 79, 0, 0.35) inset,
            0 4px 16px rgba(229, 184, 75, 0.45);
        }
        .portal-nav-pill.is-idle {
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.03) 100%);
          color: #F8F5EE;
          border: 1px solid rgba(212, 168, 67, 0.28);
          box-shadow:
            0 1px 0 rgba(255, 255, 255, 0.14) inset,
            0 3px 10px rgba(0, 0, 0, 0.38);
          backdrop-filter: blur(8px);
        }
        .portal-nav-pill.is-idle:hover {
          transform: translateY(-1.5px);
          background: linear-gradient(180deg, #FFF5C0 0%, #E7BC52 52%, #C89628 100%);
          color: #111111;
          border-color: rgba(255, 245, 192, 0.92);
          box-shadow:
            0 1px 1px rgba(255, 255, 255, 0.85) inset,
            0 6px 20px rgba(229, 184, 75, 0.45);
        }
        .portal-nav-hotline {
          background: linear-gradient(135deg, rgba(212, 168, 67, 0.22) 0%, rgba(194, 52, 43, 0.22) 100%);
          border: 1px solid rgba(255, 224, 130, 0.45);
          color: #FFE082;
          box-shadow:
            0 1px 0 rgba(255, 243, 176, 0.25) inset,
            0 4px 16px rgba(0, 0, 0, 0.4),
            0 0 18px rgba(212, 168, 67, 0.18);
          transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease-out, border-color 200ms ease-out;
        }
        .portal-nav-hotline:hover {
          transform: translateY(-1.5px);
          border-color: rgba(255, 224, 130, 0.85);
          box-shadow:
            0 1px 0 rgba(255, 243, 176, 0.4) inset,
            0 6px 22px rgba(229, 184, 75, 0.35);
        }
      `}</style>
    </header>
  );
}
