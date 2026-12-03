'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Clock,
  CheckCircle2,
  Lock,
  ArrowRight,
  X,
  RefreshCw,
  PhoneCall,
  AlertTriangle,
  PackageOpen,
} from 'lucide-react';
import {
  AssetCategoryCode,
  BRAND_446,
  LiquidationStatus,
  type LiquidationItemDto,
} from '@webcamdo/contracts';
import { getPortalLiquidationBadge } from '@webcamdo/ui/portal';
import { formatVnd } from '@webcamdo/ui';
import {
  getPortalLiquidationItems,
  postReserveLiquidation,
} from '@/lib/portal-api';
import { trackLiquidationReserved } from '@/lib/ad-tracking';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

interface LiquidationShowcaseProps {
  readonly initialItems: readonly LiquidationItemDto[];
  readonly initialOffline?: boolean | undefined;
  readonly mode?: 'home' | 'catalog' | undefined;
}

type CategoryFilterKey = 'ALL' | 'CAR' | 'MOTO' | 'PHONE' | 'LAPTOP' | 'CAMERA';

const CATEGORY_FILTERS: readonly {
  readonly key: CategoryFilterKey;
  readonly label: string;
}[] = [
  { key: 'ALL', label: 'Tất cả sản phẩm' },
  { key: 'CAR', label: 'Ô tô đã kiểm định' },
  { key: 'MOTO', label: 'Xe máy chính chủ' },
  { key: 'PHONE', label: 'Điện thoại iPhone' },
  { key: 'LAPTOP', label: 'Laptop & MacBook' },
  { key: 'CAMERA', label: 'Máy ảnh & Lens' },
];

const MAX_RESERVATION_SECONDS = 900; // Strictly clamp countdown to <= 15:00

function resolveLiquidationItemNoun(
  categoryCode: LiquidationItemDto['categoryCode'] | undefined,
): 'xe' | 'máy' | 'tài sản' {
  if (
    categoryCode === AssetCategoryCode.CAR ||
    categoryCode === AssetCategoryCode.CAR_CAVET ||
    categoryCode === AssetCategoryCode.MOTORBIKE ||
    categoryCode === AssetCategoryCode.MOTORBIKE_CAVET ||
    categoryCode === AssetCategoryCode.MOTORBIKE_CUSTODY
  ) {
    return 'xe';
  }
  if (
    categoryCode === AssetCategoryCode.PHONE ||
    categoryCode === AssetCategoryCode.PHONE_LAPTOP ||
    categoryCode === AssetCategoryCode.LAPTOP ||
    categoryCode === AssetCategoryCode.CAMERA
  ) {
    return 'máy';
  }
  return 'tài sản';
}

function formatCountdown(isoDeadline: string | undefined, nowMs: number): string | null {
  if (!isoDeadline) {
    return null;
  }
  // 3 — pre-hydration ticks render a stable placeholder, never a server-clock value.
  if (nowMs <= 0) {
    return '--:--';
  }
  const target = Date.parse(isoDeadline);
  if (!Number.isFinite(target)) {
    return null;
  }
  const rawSec = Math.max(0, Math.ceil((target - nowMs) / 1000));
  const diffSec = Math.min(MAX_RESERVATION_SECONDS, rawSec);
  const mm = String(Math.floor(diffSec / 60)).padStart(2, '0');
  const ss = String(diffSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function prettifyIsoTimestampsInMessage(msg: string): string {
  return msg.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, (iso) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      return iso;
    }
    return parsed.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
  });
}

export function LiquidationShowcase({
  initialItems,
  initialOffline = false,
  mode = 'home',
}: LiquidationShowcaseProps) {
  const [items, setItems] = useState<readonly LiquidationItemDto[]>(initialItems);
  const [isOffline, setIsOffline] = useState<boolean>(initialOffline);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterKey>('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // 3 — start at 0 (SSR-safe); real clock is only injected inside useEffect.
  const [nowMs, setNowMs] = useState<number>(0);

  // Modal state for 15-minute reservation (Decree 13 consent defaults to false)
  const [reservingItem, setReservingItem] = useState<LiquidationItemDto | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [reservedSuccessItem, setReservedSuccessItem] =
    useState<LiquidationItemDto | null>(null);

  const reserveDialogRef = useRef<HTMLDivElement | null>(null);
  const reserveNameInputRef = useRef<HTMLInputElement | null>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  async function refreshCatalog() {
    setRefreshing(true);
    try {
      const latest = await getPortalLiquidationItems();
      setItems(latest);
      setIsOffline(false);
    } catch {
      // Catch background refresh failures cleanly — never leak unhandledrejection
      setIsOffline(true);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void refreshCatalog();
  }, []);

  // 3 — clock only lives on the client after mount (zero hydration drift).
  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const hasReservedItem = useMemo(
    () =>
      items.some((entry) => entry.status === LiquidationStatus.RESERVED) ||
      Boolean(reservedSuccessItem),
    [items, reservedSuccessItem],
  );

  // 5 — tick only while a RESERVED item is on screen (no idle interval).
  useEffect(() => {
    if (!hasReservedItem) {
      return;
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasReservedItem]);

  // 5 — when a reservation TTL lapses, roll the shelf back via a throttled refresh.
  const hasExpiredReservation = useMemo(() => {
    if (nowMs <= 0) {
      return false;
    }
    return items.some((entry) => {
      if (entry.status !== LiquidationStatus.RESERVED || !entry.reservedUntilIso) {
        return false;
      }
      const target = Date.parse(entry.reservedUntilIso);
      return Number.isFinite(target) && target <= nowMs;
    });
  }, [items, nowMs]);

  const lastExpiryRefreshRef = useRef(0);
  useEffect(() => {
    if (!hasExpiredReservation || refreshing) {
      return;
    }
    const clockNow = Date.now();
    if (clockNow - lastExpiryRefreshRef.current < 15000) {
      return;
    }
    lastExpiryRefreshRef.current = clockNow;
    void refreshCatalog();
  }, [hasExpiredReservation, refreshing]);

  function openReservationModal(item: LiquidationItemDto) {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      previousActiveElementRef.current = document.activeElement;
    }
    setCustomerName('');
    setPhone('');
    setConsentAccepted(false);
    setReservedSuccessItem(null);
    setModalError(null);
    setReservingItem(item);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        reserveNameInputRef.current?.focus({ preventScroll: true });
      });
    });
  }

  function closeReservationModal() {
    setReservingItem(null);
  }

  // Reset PII fields when modal closes + keyboard focus-trap & focus restoration
  useEffect(() => {
    if (!reservingItem) {
      setCustomerName('');
      setPhone('');
      setConsentAccepted(false);
      setModalError(null);
      setReservedSuccessItem(null);
      if (previousActiveElementRef.current?.isConnected) {
        previousActiveElementRef.current.focus?.();
      }
      previousActiveElementRef.current = null;
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setReservingItem(null);
        return;
      }
      if (event.key !== 'Tab' || !reserveDialogRef.current) {
        return;
      }
      const focusables = Array.from(
        reserveDialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }
      const current = document.activeElement;
      if (event.shiftKey && (current === first || !reserveDialogRef.current.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (current === last || !reserveDialogRef.current.contains(current))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [reservingItem]);

  useEffect(() => {
    return () => {
      if (previousActiveElementRef.current) {
        previousActiveElementRef.current.focus?.();
        previousActiveElementRef.current = null;
      }
    };
  }, []);

  const displayedItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (onlyAvailable && item.status !== LiquidationStatus.AVAILABLE) {
        return false;
      }
      switch (categoryFilter) {
        case 'CAR':
          return (
            item.categoryCode === AssetCategoryCode.CAR ||
            item.categoryCode === AssetCategoryCode.CAR_CAVET
          );
        case 'MOTO':
          return (
            item.categoryCode === AssetCategoryCode.MOTORBIKE ||
            item.categoryCode === AssetCategoryCode.MOTORBIKE_CAVET ||
            item.categoryCode === AssetCategoryCode.MOTORBIKE_CUSTODY
          );
        case 'PHONE':
          return (
            item.categoryCode === AssetCategoryCode.PHONE ||
            item.categoryCode === AssetCategoryCode.PHONE_LAPTOP
          );
        case 'LAPTOP':
          return (
            item.categoryCode === AssetCategoryCode.LAPTOP ||
            item.categoryCode === AssetCategoryCode.PHONE_LAPTOP
          );
        case 'CAMERA':
          return (
            item.categoryCode === AssetCategoryCode.CAMERA ||
            item.categoryCode === AssetCategoryCode.LUXURY_WATCH_GOLD ||
            item.categoryCode === AssetCategoryCode.LUXURY_BAG
          );
        default:
          return true;
      }
    });

    return mode === 'home' ? filtered.slice(0, 4) : filtered;
  }, [items, categoryFilter, onlyAvailable, mode]);

  const reservingNoun = resolveLiquidationItemNoun(reservingItem?.categoryCode);
  const reservedNoun = resolveLiquidationItemNoun(reservedSuccessItem?.categoryCode);

  async function handleReserveSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reservingItem) {
      return;
    }
    const trimmedName = customerName.trim();
    const rawDigits = phone.replace(/\D/g, '');
    const normalizedDigits =
      rawDigits.startsWith('84') && rawDigits.length === 11
        ? `0${rawDigits.slice(2)}`
        : rawDigits;

    if (trimmedName.length < 2) {
      setModalError(`Vui lòng nhập họ tên người hẹn xem ${reservingNoun}.`);
      return;
    }
    if (!/^0[35789]\d{8}$/.test(normalizedDigits)) {
      setModalError('Vui lòng nhập số điện thoại di động Việt Nam hợp lệ gồm 10 chữ số.');
      return;
    }
    if (!consentAccepted) {
      setModalError(
        'Quý khách vui lòng tích chọn đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.',
      );
      return;
    }

    setModalError(null);
    setSubmitting(true);
    try {
      const updated = await postReserveLiquidation(reservingItem.id, {
        customerName: trimmedName,
        phone: normalizedDigits,
      });
      setItems((prev) =>
        prev.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      // Sync client clock immediately before showing success modal so countdown <= 15:00
      setNowMs(Date.now());
      trackLiquidationReserved({
        categoryCode: reservingItem.categoryCode,
        priceVnd: reservingItem.liquidationPriceVnd,
      });
      setReservedSuccessItem(updated);
    } catch (err) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : 'Sản phẩm vừa được khách hàng khác giữ chỗ. Vui lòng làm mới danh sách.';
      setModalError(prettifyIsoTimestampsInMessage(rawMessage));
      void refreshCatalog();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollReveal>
      <section
        className={
          mode === 'catalog'
            ? 'py-10 sm:py-14'
            : 'border-t border-[#E3E9F2] bg-[var(--cd-cream)] py-14 sm:py-16'
        }
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {mode === 'home' ? (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <span className="bank-kicker-gold">
                  Nguồn gốc pháp lý rõ ràng • Đặt giữ miễn phí 15 phút
                </span>
                <h2 className="mt-2 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]">
                  Kho tài sản thanh lý chính hãng giá tốt
                </h2>
                <p className="mt-2 max-w-2xl text-base leading-[1.55] text-[#4F566B]">
                  Toàn bộ ô tô, xe máy, điện thoại, laptop và máy ảnh thanh lý đều đã kiểm định kỹ thuật đa điểm minh bạch.
                </p>
              </div>

              <Link
                href="/thanh-ly"
                className="bank-focus inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-2 text-[15px] font-bold text-[#C2342B] transition-colors hover:text-[#9E241C]"
              >
                <span>Xem toàn bộ kho thanh lý</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            </div>
          ) : (
            /* Clean Retail Catalog Filter & Live Sync Bar on /thanh-ly */
            <div className="space-y-3.5 border-b border-[#E3E9F2] pb-5">
              <h2 className="text-[22px] sm:text-[24px] font-bold leading-snug text-[var(--bank-navy-ink)]">
                Danh mục tài sản thanh lý tại phòng giao dịch
              </h2>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_FILTERS.map((cat) => {
                    const active = categoryFilter === cat.key;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setCategoryFilter(cat.key)}
                        className={`bank-focus min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold transition-colors duration-150 ${
                          active
                            ? 'bg-[#D5B35C] text-black shadow-[0_1px_2px_rgba(213,179,92,0.3)]'
                            : 'border border-[#D5B35C] bg-white text-[#4F566B] hover:border-[#c3a06b] hover:text-[#1a1a1a]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void refreshCatalog()}
                  disabled={refreshing}
                  className="bank-focus inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-[#C9D4E5] bg-white px-4 py-2 text-sm font-bold text-[var(--bank-navy)] transition-colors duration-150 hover:border-[var(--bank-cobalt)] hover:bg-[#EEF3FC] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
                  />
                  <span>Đồng bộ trạng thái kho</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <label className="bank-focus inline-flex min-h-[44px] cursor-pointer select-none items-center gap-2 rounded-lg px-1 font-semibold text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => setOnlyAvailable(e.target.checked)}
                    className="h-4 w-4 rounded border-[#C9D4E5] accent-[var(--bank-navy)]"
                  />
                  <span>Chỉ hiện sản phẩm sẵn sàng giao dịch</span>
                </label>
                <span className="text-[#4F566B] tabular-nums">
                  Hiển thị <strong className="text-[#0F172A]">{displayedItems.length}</strong> tài sản
                </span>
              </div>
            </div>
          )}

          {/* Offline warning banner when stale items exist on screen */}
          {isOffline && items.length > 0 && (
            <div
              role="status"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-[#92400E]"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                <span>
                  Kết nối tới kho trung tâm đang tạm gián đoạn. Trạng thái giữ chỗ trực tiếp sẽ được đồng bộ lại ngay khi khôi phục.
                </span>
              </span>
              <button
                type="button"
                onClick={() => void refreshCatalog()}
                disabled={refreshing}
                className="bank-focus inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-sm font-bold text-[#78350F] hover:bg-amber-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Thử kết nối lại</span>
              </button>
            </div>
          )}

          {/* Clean Offline Status Card (NEVER render fake reservable SKUs when Core API is unreachable!) */}
          {isOffline && items.length === 0 ? (
            <div className="bank-card mx-auto mt-7 max-w-2xl p-6 text-center sm:p-8">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-[#B45309]">
                <AlertTriangle className="h-6 w-6 shrink-0" />
              </div>
              <h3 className="mt-3 text-xl font-bold text-[var(--bank-navy-ink)]">
                Danh mục hàng thanh lý đang tạm gián đoạn kết nối
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#4F566B]">
                Hệ thống {BRAND_446.brandName} không hiển thị dữ liệu giả định khi máy chủ kho đang bảo trì hoặc mất kết nối. Quý khách vui lòng bấm tải lại hoặc liên hệ trực tiếp Hotline để kiểm tra sản phẩm sẵn có tại phòng giao dịch.
              </p>
              <div className="mt-5 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => void refreshCatalog()}
                  disabled={refreshing}
                  className="bank-btn bank-btn-primary bank-focus cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Đang kết nối lại...' : 'Thử tải lại danh mục'}</span>
                </button>
                <a
                  href={BRAND_446.hotlineTelHref}
                  className="bank-btn bank-btn-ghost bank-focus vnd-num whitespace-nowrap"
                >
                  <PhoneCall className="h-4 w-4 shrink-0 text-[#C2342B]" />
                  <span>Gọi {BRAND_446.hotlinePrimary}</span>
                </a>
              </div>
            </div>
          ) : !isOffline && items.length === 0 ? (
            /* Empty live shelf (0 items from live API) */
            <div className="bank-card mx-auto mt-7 max-w-2xl p-6 text-center sm:p-8">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bank-tint)] text-[var(--bank-navy)]">
                <PackageOpen className="h-6 w-6 shrink-0" />
              </div>
              <h3 className="mt-3 text-xl font-bold text-[var(--bank-navy-ink)]">
                Hiện chưa có tài sản thanh lý mở bán mới
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#4F566B]">
                Các sản phẩm đợt trước đã hoàn tất giao dịch hoặc được chủ hợp đồng gia hạn giữ lại. Quý khách có thể gọi Hotline hoặc nhắn Zalo để nhận thông báo sớm khi có đợt thanh lý tiếp theo.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={BRAND_446.hotlineTelHref}
                  className="bank-btn bank-btn-primary bank-focus vnd-num whitespace-nowrap"
                >
                  <PhoneCall className="h-4 w-4 shrink-0" />
                  <span>Hotline {BRAND_446.hotlinePrimary}</span>
                </a>
              </div>
            </div>
          ) : displayedItems.length === 0 ? (
            /* Active filters matched 0 items */
            <div className="bank-card mx-auto mt-7 max-w-xl p-6 text-center sm:p-8">
              <h3 className="text-lg font-bold text-[var(--bank-navy-ink)]">
                Không có tài sản khớp bộ lọc đang chọn
              </h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[#4F566B]">
                Quý khách có thể xem toàn bộ danh mục sản phẩm thanh lý hiện có tại các phòng giao dịch.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('ALL');
                  setOnlyAvailable(false);
                }}
                className="bank-btn bank-btn-ghost bank-focus mt-4 cursor-pointer"
              >
                <span>Xem tất cả sản phẩm</span>
              </button>
            </div>
          ) : (
            /* Single-Ribbon E-Commerce Retail Shelf Grid */
            <ScrollReveal stagger>
              <div
                className={`mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                  mode === 'catalog' ? 'lg:grid-cols-3' : 'xl:grid-cols-4'
                }`}
              >
                {displayedItems.map((item) => {
                  const statusBadge = getPortalLiquidationBadge(item.status);
                  const countdown = formatCountdown(item.reservedUntilIso, nowMs);
                  const isAvailable = item.status === LiquidationStatus.AVAILABLE;
                  const isLockedByOwner =
                    item.status === LiquidationStatus.LOCKED_BY_CONTRACT;

                  return (
                    <article
                      key={item.id}
                      className="bank-card bank-card-lift flex h-full flex-col overflow-hidden p-3.5 sm:p-4"
                    >
                      <div className="bank-photo relative aspect-[16/10] w-full bg-[#EEF3FC]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          width={880}
                          height={660}
                          loading="lazy"
                          decoding="async"
                          className={`h-full w-full object-cover object-center ${
                            !isAvailable ? 'opacity-85' : ''
                          }`}
                        />

                        {isAvailable ? (
                          <span
                            style={{
                              background:
                                'linear-gradient(rgba(245,166,35,.12), rgba(245,166,35,.12)), rgba(255,255,255,.94)',
                            }}
                            className="absolute right-2.5 top-2.5 rounded-lg px-2.5 py-1 text-sm font-extrabold text-[#8A5A05] tabular-nums shadow-[0_1px_2px_rgba(16,24,40,0.16)]"
                          >
                            Tiết kiệm -{item.discountPct}%
                          </span>
                        ) : (
                          <span
                            style={{
                              backgroundColor: statusBadge.bgHex,
                              color: statusBadge.textHex,
                            }}
                            className="absolute right-2.5 top-2.5 rounded-lg px-2.5 py-1 text-sm font-bold shadow-[0_1px_2px_rgba(16,24,40,0.12)]"
                          >
                            {statusBadge.label}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col px-1.5 pb-1 pt-3.5 sm:px-2.5">
                        <div className="text-sm font-medium leading-snug text-[#4F566B] tabular-nums">
                          Đã kiểm định {item.inspectionStepsCount} bước • {item.sku}
                        </div>

                        <h3 className="mt-1.5 line-clamp-2 min-h-[2.75rem] text-[17px] font-bold leading-snug text-[#0F172A]">
                          {item.title}
                        </h3>

                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#4F566B]">
                          {item.conditionSummary}
                        </p>

                        <div className="mt-auto pt-4">
                          <div className="border-t border-dashed border-[#C9D4E5] pt-3.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
                              <strong className="bank-stat whitespace-nowrap text-[22px]">
                                {formatVnd(item.liquidationPriceVnd)}
                              </strong>
                              <span className="text-sm font-medium whitespace-nowrap text-[#64748B] line-through">
                                {formatVnd(item.originalPriceVnd)}
                              </span>
                            </div>

                            <div className="mt-2 flex min-w-0 items-start gap-1.5 text-sm font-medium leading-snug text-[#334155]">
                              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                              <span className="min-w-0">{item.branchName}</span>
                            </div>

                            {isAvailable ? (
                              <button
                                type="button"
                                onClick={() => openReservationModal(item)}
                                className="bank-btn bank-btn-primary bank-focus mt-3.5 w-full cursor-pointer"
                              >
                                <Clock className="h-4 w-4 shrink-0" />
                                <span>Giữ chỗ 15 phút</span>
                              </button>
                            ) : isLockedByOwner ? (
                              <div className="mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#C9D4E5] bg-[#EEF3FC] px-3 py-2 text-center text-sm font-semibold text-[var(--bank-navy)]">
                                <Lock className="h-4 w-4 shrink-0" />
                                <span>Đã khóa theo hợp đồng gốc</span>
                              </div>
                            ) : (
                              <div className="mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-center text-sm font-semibold text-[#B45309] tabular-nums">
                                <Clock className="h-4 w-4 shrink-0" />
                                <span>
                                  Đang có khách giữ chỗ {countdown ? `(${countdown})` : ''}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </ScrollReveal>
          )}
        </div>

        {/* Live 15-Minute Liquidation Reservation Modal */}
        {reservingItem && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reserve-liquidation-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-3 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closeReservationModal();
              }
            }}
          >
            <div
              ref={reserveDialogRef}
              style={{ boxShadow: 'var(--shadow-pop)' }}
              className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-[20px] border border-[#E3E9F2] bg-white p-5 sm:p-6"
            >
              <button
                type="button"
                onClick={closeReservationModal}
                aria-label="Đóng cửa sổ giữ tài sản"
                className="bank-focus absolute right-4 top-4 inline-flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[#E3E9F2] bg-[#F5F7FB] text-[#4F566B] transition-colors duration-150 hover:bg-[#E3E9F2] hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>

              {reservedSuccessItem ? (
                <div>
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[#15803D]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <span>Xác nhận giữ chỗ thành công</span>
                  </div>
                  <h3
                    id="reserve-liquidation-title"
                    className="mt-1.5 pr-10 text-xl font-bold text-[#0F172A]"
                  >
                    Đã khóa giữ chỗ sản phẩm trong 15 phút
                  </h3>
                  <p className="mt-1.5 text-[15px] leading-[1.55] text-[#334155]">
                    Hệ thống đã tạm khóa mã{' '}
                    <strong className="whitespace-nowrap text-[#0F172A] tabular-nums">
                      {reservedSuccessItem.sku}
                    </strong>{' '}
                    cho số điện thoại{' '}
                    <strong className="whitespace-nowrap tabular-nums">
                      {reservedSuccessItem.reservedByPhoneMasked ?? phone}
                    </strong>
                    . Chuyên viên sẽ gọi lại hẹn xem {reservedNoun} trực tiếp tại{' '}
                    <strong>{reservedSuccessItem.branchName}</strong>.
                  </p>

                  <div className="mt-4 space-y-2.5 border-t border-dashed border-[#C9D4E5] pt-3 text-sm tabular-nums">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[#334155]">Giá ưu đãi thanh lý:</span>
                      <strong className="whitespace-nowrap font-bold text-[#C2342B]">
                        {formatVnd(reservedSuccessItem.liquidationPriceVnd)}
                      </strong>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[#334155]">Thời gian giữ chỗ còn lại:</span>
                      <strong className="whitespace-nowrap font-bold text-[var(--bank-navy)]">
                        {formatCountdown(reservedSuccessItem.reservedUntilIso, nowMs) ??
                          '15:00'}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#E3E9F2] pt-4">
                    <a
                      href={BRAND_446.hotlineTelHref}
                      className="bank-focus inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap text-[15px] font-bold text-[var(--bank-navy)] tabular-nums"
                    >
                      <PhoneCall className="h-4 w-4 shrink-0" />
                      {BRAND_446.hotlinePrimary}
                    </a>
                    <button
                      type="button"
                      onClick={closeReservationModal}
                      className="bank-btn bank-btn-primary bank-focus cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReserveSubmit} noValidate>
                  <h3
                    id="reserve-liquidation-title"
                    className="pr-10 text-xl font-bold text-[var(--bank-navy-ink)]"
                  >
                    Đặt giữ {reservingNoun} miễn phí 15 phút
                  </h3>
                  <p className="mt-1.5 text-[15px] leading-normal text-[#334155]">
                    Quý khách không cần đặt cọc trước. Để lại số điện thoại để chuyên viên liên hệ hẹn xem {reservingNoun} và biên bản kiểm định {reservingItem.inspectionStepsCount} bước trực tiếp.
                  </p>

                  <div className="mt-3.5 flex items-start gap-3.5 border-y border-dashed border-[#C9D4E5] py-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={reservingItem.imageUrl}
                      alt={reservingItem.title}
                      width={84}
                      height={64}
                      loading="lazy"
                      decoding="async"
                      className="h-16 w-20 shrink-0 rounded-xl border border-[#E3E9F2] object-cover"
                    />
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-[15px] font-bold leading-snug text-[#0F172A]">
                        {reservingItem.title}
                      </div>
                      <div className="mt-0.5 whitespace-nowrap text-base font-extrabold text-[#C2342B] tabular-nums">
                        {formatVnd(reservingItem.liquidationPriceVnd)}
                      </div>
                      <div className="mt-0.5 text-sm text-[#4F566B]">
                        {reservingItem.branchName}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 space-y-3">
                    <div>
                      <label
                        htmlFor="reserve-customer-name"
                        className="mb-1 block text-sm font-bold text-[#0F172A]"
                      >
                        Họ và tên người hẹn xem {reservingNoun} *
                      </label>
                      <input
                        ref={reserveNameInputRef}
                        id="reserve-customer-name"
                        type="text"
                        autoComplete="name"
                        aria-required="true"
                        maxLength={120}
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          if (modalError) setModalError(null);
                        }}
                        placeholder="Nhập họ tên Quý khách"
                        className="bank-focus min-h-[46px] w-full rounded-xl border border-[#C9D4E5] bg-[#F5F7FB] px-3.5 py-2 text-base text-[#0F172A] transition-colors duration-150 focus:border-[var(--bank-cobalt)] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="reserve-customer-phone"
                        className="mb-1 block text-sm font-bold text-[#0F172A]"
                      >
                        Số điện thoại xác nhận mã giữ chỗ *
                      </label>
                      <input
                        id="reserve-customer-phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        aria-required="true"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (modalError) setModalError(null);
                        }}
                        placeholder="09xx xxx xxx"
                        className="bank-focus min-h-[46px] w-full rounded-xl border border-[#C9D4E5] bg-[#F5F7FB] px-3.5 py-2 text-base font-semibold text-[#0F172A] tabular-nums transition-colors duration-150 focus:border-[var(--bank-cobalt)] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex min-h-[44px] items-start gap-2.5 rounded-xl border border-[#E3E9F2] bg-[#F8FAFC] px-3 py-2.5">
                      <input
                        id="reserve-consent-nd13"
                        type="checkbox"
                        checked={consentAccepted}
                        onChange={(e) => {
                          setConsentAccepted(e.target.checked);
                          if (modalError) setModalError(null);
                        }}
                        className="bank-focus mt-0.5 h-[20px] w-[20px] shrink-0 cursor-pointer rounded accent-[var(--bank-navy)]"
                      />
                      <label
                        htmlFor="reserve-consent-nd13"
                        className="cursor-pointer text-sm leading-snug text-[#334155]"
                      >
                        Tôi đồng ý để {BRAND_446.brandName} liên hệ xác nhận lịch hẹn và bảo vệ dữ liệu theo{' '}
                        <Link
                          href="/chinh-sach-bao-mat"
                          onClick={closeReservationModal}
                          className="font-bold text-[var(--bank-navy)] underline underline-offset-2 hover:text-[var(--bank-cobalt)]"
                        >
                          Chính sách bảo mật (NĐ 13/2023)
                        </Link>
                        .
                      </label>
                    </div>

                    {modalError && (
                      <p
                        role="alert"
                        className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-[#B82912]"
                      >
                        {modalError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="bank-btn bank-btn-primary bank-focus min-h-[48px] py-2.5 w-full cursor-pointer disabled:opacity-60"
                    >
                      {submitting
                        ? 'Đang khóa mã sản phẩm...'
                        : `Xác nhận giữ ${reservingNoun} 15 phút`}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </section>
    </ScrollReveal>
  );
}
