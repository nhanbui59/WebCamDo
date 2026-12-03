'use client';

import { useEffect, useState } from 'react';
import { PhoneCall, MessageCircle, MessageSquare } from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';

function isEditableFormElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/** Shared gold-ring pulse sibling — renders an expanding ring around any CTA button */
function GoldPulseRing({ delayed = false }: { delayed?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 rounded-full ${delayed ? 'cta-pulse-ring-delayed' : 'cta-pulse-ring'}`}
      style={{ background: 'rgba(227, 193, 143, 0.35)' }}
    />
  );
}

export function FloatingConversionDock() {
  const [keyboardActive, setKeyboardActive] = useState(false);

  useEffect(() => {
    let blurTimer: number | undefined;

    function handleFocusIn(event: FocusEvent) {
      if (isEditableFormElement(event.target)) {
        window.clearTimeout(blurTimer);
        setKeyboardActive(true);
      }
    }

    function handleFocusOut(event: FocusEvent) {
      if (isEditableFormElement(event.target)) {
        window.clearTimeout(blurTimer);
        blurTimer = window.setTimeout(() => {
          if (!isEditableFormElement(document.activeElement)) {
            setKeyboardActive(false);
          }
        }, 160);
      }
    }

    function handleViewportResize() {
      const vv = window.visualViewport;
      if (!vv) {
        return;
      }
      const shrunkByKeyboard = vv.height < window.innerHeight * 0.78;
      if (shrunkByKeyboard) {
        setKeyboardActive(true);
      } else if (!isEditableFormElement(document.activeElement)) {
        setKeyboardActive(false);
      }
    }

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    window.visualViewport?.addEventListener('resize', handleViewportResize);

    return () => {
      window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  return (
    <>
      {/* Desktop & Laptop: Vertical icon stack on right side — Zalo (#0068FF) & Hotline (#C2342B) */}
      <aside
        aria-label={`Kênh tư vấn nhanh Zalo và Hotline ${BRAND_446.brandName}`}
        className="pointer-events-none hidden lg:flex fixed right-3.5 2xl:right-7 bottom-6 z-40 flex-col items-end gap-3 w-fit"
      >
        {/* 1. Zalo — #0068FF */}
        <a
          href={BRAND_446.zaloUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chat Zalo tư vấn báo giá 30 giây ${BRAND_446.hotlinePrimary}`}
          title={`Chat Zalo ${BRAND_446.hotlinePrimary}`}
          className="cta-bounce-zalo bank-focus pointer-events-auto relative inline-flex min-h-[52px] w-[52px] 2xl:w-auto 2xl:px-4 shrink-0 items-center justify-center gap-2 rounded-full bg-[#0068FF] text-sm font-extrabold text-white shadow-[0_4px_16px_rgba(0,104,255,0.45)] transition-colors duration-150 hover:bg-[#0052CC]"
        >
          <GoldPulseRing />
          <MessageCircle className="cta-zalo-wiggle relative h-6 w-6 shrink-0 fill-white text-white" />
          <span className="hidden 2xl:inline whitespace-nowrap">Chat Zalo</span>
        </a>

        {/* 2. Hotline — WCAG AA darkened red (#C2342B) */}
        <a
          href={BRAND_446.hotlineTelHref}
          aria-label={`Gọi ngay Hotline ${BRAND_446.hotlinePrimary}`}
          title={BRAND_446.hotlinePrimary}
          className="cta-bounce-phone bank-focus pointer-events-auto relative inline-flex min-h-[52px] w-[52px] 2xl:w-auto 2xl:px-4 shrink-0 items-center justify-center gap-2 rounded-full bg-[#C2342B] text-sm font-extrabold text-white shadow-[0_4px_16px_rgba(194,52,43,0.45)] transition-colors duration-150 hover:bg-[#A62820] vnd-num"
        >
          <GoldPulseRing delayed />
          <PhoneCall className="cta-phone-ring relative h-6 w-6 shrink-0 text-white" />
          <span className="hidden 2xl:inline whitespace-nowrap">
            {BRAND_446.hotlinePrimary}
          </span>
        </a>

        {/* 3. SMS — high-contrast obsidian & gold */}
        <a
          href={BRAND_446.smsHref}
          title={`Nhắn SMS ${BRAND_446.hotlinePrimary}`}
          aria-label={`Nhắn SMS tới ${BRAND_446.hotlinePrimary}`}
          className="bank-focus pointer-events-auto relative inline-flex min-h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border border-[#D4A843]/60 bg-[#1a1a1a] text-[#FFE082] shadow-[0_4px_16px_rgba(0,0,0,0.38)] transition-transform duration-150 hover:scale-105"
        >
          <MessageSquare className="relative h-5 w-5 shrink-0" />
          <span className="hidden">SMS {BRAND_446.hotlinePrimary}</span>
        </a>
      </aside>

      {/* Mobile & Tablet: Bottom conversion bar — Gọi Hotline (#C2342B), Zalo (#0068FF), SMS */}
      <div
        role="navigation"
        aria-label="Thanh liên hệ nhanh Zalo và Hotline trên điện thoại"
        className={`lg:hidden fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#E3C18F] bg-[#1a1a1a]/96 backdrop-blur-md px-2 min-[360px]:px-3 pt-2.5 min-[360px]:pt-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] shadow-[0_-4px_8px_-4px_rgba(0,0,0,0.4),0_-24px_56px_-16px_rgba(0,0,0,0.5)] transition-[transform,opacity] duration-200 ease-out ${
          keyboardActive
            ? 'translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="mx-auto grid max-w-lg grid-cols-[minmax(0,1.62fr)_minmax(0,0.88fr)_minmax(0,0.88fr)] gap-1.5 min-[360px]:grid-cols-[minmax(0,1.9fr)_minmax(0,0.92fr)_minmax(0,0.92fr)] min-[360px]:gap-2 sm:gap-2.5">
          <a
            href={BRAND_446.hotlineTelHref}
            aria-label={`Gọi Hotline ${BRAND_446.hotlinePrimary}`}
            className="cta-hop-mobile-phone bank-focus flex min-h-[52px] min-w-0 items-center justify-center gap-1 rounded-xl bg-[#C2342B] px-1.5 text-sm font-extrabold text-white shadow-[0_4px_12px_rgba(194,52,43,0.35)] hover:bg-[#A62820] vnd-num whitespace-nowrap transition-colors duration-150"
          >
            <PhoneCall className="cta-phone-ring h-4 w-4 shrink-0" />
            <span className="min-w-0">
              <span className="hidden min-[385px]:inline">Gọi </span>
              {BRAND_446.hotlinePrimary}
            </span>
          </a>

          <a
            href={BRAND_446.zaloUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="cta-hop-mobile-zalo bank-focus flex min-h-[52px] min-w-0 items-center justify-center gap-1 min-[360px]:gap-1.5 rounded-xl bg-[#0068FF] px-1.5 min-[360px]:px-2 text-sm font-extrabold text-white shadow-[0_4px_12px_rgba(0,104,255,0.28)] hover:bg-[#0052CC] whitespace-nowrap transition-colors duration-150"
          >
            <MessageCircle className="cta-zalo-wiggle h-4 w-4 shrink-0 fill-white text-[#0068FF]" />
            <span>Zalo</span>
          </a>

          <a
            href={BRAND_446.smsHref}
            className="bank-focus flex min-h-[52px] min-w-0 items-center justify-center gap-1 min-[360px]:gap-1.5 rounded-xl bg-[#E3C18F] px-1.5 min-[360px]:px-2 text-sm font-extrabold text-[#1a1a1a] shadow-[0_4px_12px_rgba(227,193,143,0.3)] hover:bg-[#d4aa77] whitespace-nowrap transition-colors duration-150"
          >
            <MessageSquare className="h-4 w-4 shrink-0" />
            <span>SMS</span>
          </a>
        </div>
      </div>
    </>
  );
}
