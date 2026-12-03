'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  X,
  CheckCircle2,
  Clock,
  Home,
  PhoneCall,
  MessageCircle,
  MapPin,
} from 'lucide-react';
import {
  AppraisalMode,
  AssetCategoryCode,
  BRAND_446,
  isCanonicalAssetCategory,
  normalizeAssetCategory,
  type BranchLocationDto,
  type LeadRecordDto,
  type VndString,
} from '@webcamdo/contracts';
import { formatVnd } from '@webcamdo/ui';
import { FALLBACK_BRANCHES } from '@/lib/portal-seed-data';
import {
  getPortalBranches,
  postCreateLead,
  PortalApiError,
} from '@/lib/portal-api';
import {
  PORTAL_QUICK_LOAN_EVENT,
  type QuickLoanPrefillDetail,
} from '@/lib/quick-loan-events';
import {
  formatAttributionNote,
  trackLeadSubmitted,
} from '@/lib/ad-tracking';
import {
  STUDIO_ASSET_CATEGORIES,
  getStudioAssetConfig,
} from '@/lib/studio-asset-catalog';

function normalizeVietnameseMobilePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function sanitizeEstimatedLoanVnd(raw: unknown, fallback: VndString): VndString {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed) && BigInt(trimmed) > 0n) {
      return trimmed;
    }
  } else if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
    return String(raw);
  }
  return fallback;
}

function safeFormatVnd(amount: unknown, fallback = '0 đ'): string {
  try {
    if (typeof amount === 'string') {
      const trimmed = amount.trim();
      if (/^\d+$/.test(trimmed)) {
        return formatVnd(trimmed);
      }
    } else if (typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0) {
      return formatVnd(amount);
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function hasOwnString(obj: object, key: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    return undefined;
  }
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === 'string' ? val : undefined;
}

export function QuickLoanModal() {
  const [open, setOpen] = useState(false);
  const [branches, setBranches] = useState<readonly BranchLocationDto[]>(FALLBACK_BRANCHES);
  const branchesLoadedRef = useRef(false);
  const [assetCategory, setAssetCategory] = useState<AssetCategoryCode>(
    AssetCategoryCode.MOTORBIKE,
  );
  const [appraisalMode, setAppraisalMode] = useState<AppraisalMode>(
    AppraisalMode.DOORSTEP,
  );
  const [branchId, setBranchId] = useState<string>(FALLBACK_BRANCHES[0]!.id);
  const [deviceInput, setDeviceInput] = useState('');
  const [phone, setPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  // Decree 13/2023/NĐ-CP affirmative opt-in — MUST default to false (never pre-ticked)
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [estimatedLoanVnd, setEstimatedLoanVnd] = useState<VndString>('20000000');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDuplicateError, setIsDuplicateError] = useState(false);
  const [createdLead, setCreatedLead] = useState<LeadRecordDto | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(180);

  const deviceInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const consentInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const idempotencyKeyRef = useRef<string>('');

  const activeConfig = getStudioAssetConfig(assetCategory);

  // Lazy-fetch live branches only when modal first opens (zero wasted fetch on landing page view)
  useEffect(() => {
    if (!open || branchesLoadedRef.current) {
      return;
    }
    branchesLoadedRef.current = true;
    let active = true;
    void getPortalBranches()
      .then((liveBranches) => {
        if (active && liveBranches.length > 0) {
          setBranches(liveBranches);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    function handleOpenRequest(event: Event) {
      if (
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement &&
        !dialogRef.current?.contains(document.activeElement)
      ) {
        previousActiveElementRef.current = document.activeElement;
      }

      const custom = event as CustomEvent<QuickLoanPrefillDetail> | undefined;
      const rawDetail = custom?.detail;
      const detail =
        typeof rawDetail === 'object' && rawDetail !== null && !Array.isArray(rawDetail)
          ? rawDetail
          : {};

      const rawCategoryInput = hasOwnString(detail, 'assetCategory');
      let resolvedCategory: AssetCategoryCode = AssetCategoryCode.MOTORBIKE;
      if (rawCategoryInput && !['__proto__', 'constructor', 'toString', 'valueOf'].includes(rawCategoryInput)) {
        const rawNormalized = normalizeAssetCategory(rawCategoryInput);
        if (typeof rawNormalized === 'string' && isCanonicalAssetCategory(rawNormalized)) {
          resolvedCategory = rawNormalized;
        }
      }

      const cfg = getStudioAssetConfig(resolvedCategory);
      const rawModeInput = hasOwnString(detail, 'appraisalMode');
      const resolvedAppraisalMode =
        rawModeInput === AppraisalMode.AT_BRANCH || rawModeInput === AppraisalMode.DOORSTEP
          ? rawModeInput
          : cfg.defaultMode;

      const rawBranchInput = hasOwnString(detail, 'branchId');
      if (rawBranchInput && rawBranchInput.trim().length > 0) {
        setBranchId(rawBranchInput.trim());
      } else {
        setBranchId(FALLBACK_BRANCHES[0]!.id);
      }

      const rawLoanInput = Object.prototype.hasOwnProperty.call(detail, 'estimatedLoanVnd')
        ? (detail as Record<string, unknown>).estimatedLoanVnd
        : undefined;
      const sanitizedLoanVnd = sanitizeEstimatedLoanVnd(rawLoanInput, cfg.defaultLoanVnd);

      const rawModelInput = hasOwnString(detail, 'modelName');
      const sanitizedModelName = rawModelInput ? rawModelInput.trim() : '';

      setAssetCategory(resolvedCategory);
      setAppraisalMode(resolvedAppraisalMode);
      setEstimatedLoanVnd(sanitizedLoanVnd);
      setDeviceInput(sanitizedModelName);
      setCreatedLead(null);
      setErrorMsg(null);
      setIsDuplicateError(false);
      idempotencyKeyRef.current = '';
      setOpen(true);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (sanitizedModelName.length > 0) {
            phoneInputRef.current?.focus({ preventScroll: true });
          } else {
            deviceInputRef.current?.focus({ preventScroll: true });
          }
        });
      });
    }

    window.addEventListener(PORTAL_QUICK_LOAN_EVENT, handleOpenRequest);
    return () => {
      window.removeEventListener(PORTAL_QUICK_LOAN_EVENT, handleOpenRequest);
    };
  }, []);

  // Reset contact & consent fields when modal closes
  useEffect(() => {
    if (!open) {
      setPhone('');
      setCustomerName('');
      setConsentAccepted(false);
      setErrorMsg(null);
      setIsDuplicateError(false);
      idempotencyKeyRef.current = '';
      if (previousActiveElementRef.current?.isConnected) {
        previousActiveElementRef.current.focus?.();
      }
      previousActiveElementRef.current = null;
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) {
        return;
      }
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }
      const current = document.activeElement;
      if (e.shiftKey && (current === first || !dialogRef.current.contains(current))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (current === last || !dialogRef.current.contains(current))) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (previousActiveElementRef.current?.isConnected) {
        previousActiveElementRef.current.focus?.();
      }
      previousActiveElementRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!createdLead) {
      return;
    }
    const deadlineMs = Date.parse(createdLead.slaDeadlineIso);
    const updateTimer = () => {
      const diffSec = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemainingSeconds(Number.isFinite(diffSec) ? diffSec : 180);
    };
    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [createdLead]);

  if (!open) {
    return null;
  }

  function handleCategorySwitch(nextCategory: AssetCategoryCode) {
    if (nextCategory === assetCategory) {
      return;
    }
    const nextConfig = getStudioAssetConfig(nextCategory);
    setAssetCategory(nextCategory);
    setAppraisalMode(nextConfig.defaultMode);
    setEstimatedLoanVnd(nextConfig.defaultLoanVnd);
    setErrorMsg(null);
    setIsDuplicateError(false);
    setDeviceInput('');
    idempotencyKeyRef.current = '';
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedDevice = deviceInput.trim().slice(0, 160);
    if (trimmedDevice.length < 2) {
      setErrorMsg(
        'Vui lòng ghi tên dòng xe hoặc đời thiết bị cần cầm (hoặc bấm chọn gợi ý phía trên).',
      );
      setIsDuplicateError(false);
      deviceInputRef.current?.focus();
      return;
    }

    const normalizedPhone = normalizeVietnameseMobilePhone(phone);
    if (!/^0[35789]\d{8}$/.test(normalizedPhone)) {
      setErrorMsg(
        'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ gồm 10 chữ số (VD: 0909 123 456).',
      );
      setIsDuplicateError(false);
      phoneInputRef.current?.focus();
      return;
    }

    if (!consentAccepted) {
      setErrorMsg(
        'Quý khách vui lòng tích chọn đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP để gửi yêu cầu tư vấn.',
      );
      setIsDuplicateError(false);
      consentInputRef.current?.focus();
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `qlm-${normalizedPhone}-${assetCategory}-${Date.now()}`;
    }

    setErrorMsg(null);
    setIsDuplicateError(false);
    setSubmitting(true);
    try {
      const attributionNote = formatAttributionNote();
      const record = await postCreateLead(
        {
          customerName: customerName.trim().slice(0, 120) || undefined,
          phone: normalizedPhone,
          assetCategory,
          appraisalMode,
          branchId,
          estimatedLoanVnd,
          modelName: trimmedDevice,
          ...(attributionNote ? { note: attributionNote } : {}),
        },
        idempotencyKeyRef.current,
      );
      trackLeadSubmitted({
        assetCategory,
        appraisalMode,
        estimatedLoanVnd,
      });
      setCreatedLead(record);
    } catch (err) {
      idempotencyKeyRef.current = '';
      const isConflict =
        (err instanceof PortalApiError && err.statusCode === 409) ||
        (err instanceof Error &&
          (err.message.includes('409') ||
            err.message.includes('vừa gửi phiếu') ||
            err.message.includes('liên hệ trong 3 phút')));
      setIsDuplicateError(isConflict);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Không thể gửi yêu cầu lúc này. Quý khách vui lòng gọi ${BRAND_446.hotlinePrimary}.`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const ss = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-loan-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a1a1a]/70 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(false);
        }
      }}
    >
      <div
        ref={dialogRef}
        className="bank-reveal relative w-full max-w-xl max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-[20px] border border-[var(--bank-line)] bg-white px-3 pt-3 pb-0 sm:px-5 sm:pt-5 sm:pb-0 shadow-[var(--shadow-pop)]"
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Đóng cửa sổ báo giá"
          className="bank-focus absolute right-3 top-3 sm:right-4 sm:top-4 z-20 inline-flex min-h-[44px] min-w-[44px] h-11 w-11 items-center justify-center rounded-xl border border-[var(--bank-line)] bg-[var(--bank-tint)] text-[var(--bank-navy)] hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-cobalt)] transition-colors duration-150 cursor-pointer"
        >
          <X className="h-5 w-5 shrink-0" />
        </button>

        {createdLead ? (
          <div className="pb-4 sm:pb-5">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#15803D]">
              <CheckCircle2 className="h-7 w-7 shrink-0" />
            </div>
            <h3
              id="quick-loan-modal-title"
              className="mt-3 pr-11 text-xl sm:text-2xl font-extrabold text-[#1a1a1a]"
            >
              Đã nhận thông tin định giá ưu tiên
            </h3>
            <p className="mt-1.5 text-base text-[#334155]">
              Chuyên viên thẩm định sẽ liên hệ Quý khách qua điện thoại hoặc Zalo số{' '}
              <strong className="vnd-num whitespace-nowrap">{createdLead.phone}</strong>{' '}
              trong 3 phút để tư vấn hạn mức và hẹn lịch gặp thuận tiện nhất.
            </p>

            {/* Certified Appraisal Appointment Slip */}
            <div
              data-testid="certified-appointment-slip"
              className="mt-4 rounded-xl border border-[#c3a06b]/40 border-t-4 border-t-[#c3a06b] bg-[#2f2f2f] px-4 py-2"
            >
              <div className="flex items-center justify-between gap-3 border-b border-dashed border-[#c3a06b]/30 py-2.5">
                <span className="min-w-0 text-sm font-medium text-white/70">
                  Mã phiếu hẹn ưu tiên
                </span>
                <span
                  data-testid="sla-ticket-code"
                  className="shrink-0 rounded-lg bg-[#C2342B] px-3 py-1 text-sm font-extrabold text-white vnd-num whitespace-nowrap"
                >
                  {createdLead.ticketCode.startsWith('#')
                    ? createdLead.ticketCode
                    : `#${createdLead.ticketCode}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-dashed border-[#c3a06b]/30 py-2.5">
                <span className="min-w-0 text-sm font-medium text-white/70">
                  Tài sản đăng ký cầm
                </span>
                <strong className="min-w-0 text-right text-sm sm:text-[15px] font-bold text-white">
                  {createdLead.modelName}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-dashed border-[#c3a06b]/30 py-2.5">
                <span className="min-w-0 text-sm font-medium text-white/70">
                  Mức cần cầm dự kiến
                </span>
                <span
                  data-testid="sla-estimated-amount"
                  className="shrink-0 text-base font-extrabold text-[#E3C18F] vnd-num whitespace-nowrap"
                >
                  {safeFormatVnd(createdLead.estimatedLoanVnd, `${createdLead.estimatedLoanVnd} đ`)}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-white/70">
                  <Clock className="h-4 w-4 shrink-0 text-[#c3a06b]" />
                  Cam kết phản hồi SLA
                </span>
                {remainingSeconds > 0 ? (
                  <span
                    data-testid="sla-countdown-badge"
                    className="shrink-0 rounded-lg border border-[#c3a06b]/40 bg-[#c3a06b]/15 px-2.5 py-0.5 text-sm font-extrabold text-[#E3C18F] vnd-num whitespace-nowrap"
                  >
                    {mm}:{ss}
                  </span>
                ) : (
                  <div className="flex flex-col items-start sm:items-end gap-1">
                    <span
                      data-testid="sla-expired-badge"
                      className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-sm font-bold text-[#92400E]"
                    >
                      Đang kết nối chuyên viên {BRAND_446.brandName}...
                    </span>
                    <a
                      href={BRAND_446.hotlineTelHref}
                      className="bank-focus inline-flex min-h-[44px] items-center text-sm font-bold text-[#FFE082] underline underline-offset-2 vnd-num"
                    >
                      Gọi ngay {BRAND_446.hotlinePrimary}
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <a
                href={BRAND_446.zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="bank-focus inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0068FF] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0052CC] whitespace-nowrap transition-colors duration-150"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>Chat Zalo ngay</span>
              </a>
              <a
                href={BRAND_446.hotlineTelHref}
                className="bank-btn bank-btn-ghost bank-focus vnd-num whitespace-nowrap"
              >
                <PhoneCall className="h-4 w-4 shrink-0 text-[var(--bank-red)]" />
                <span>{BRAND_446.hotlinePrimary}</span>
              </a>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="bank-btn bank-btn-primary bank-focus cursor-pointer whitespace-nowrap"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {/* Selected Category Studio Header + Symmetrical 5-Category Switcher */}
            <div className="border-b border-[var(--bank-line)] pb-2 sm:pb-2.5">
              <div className="flex items-center gap-2.5 pr-12">
                <div className="flex h-10 w-12 sm:h-12 sm:w-16 shrink-0 items-center justify-center rounded-xl border border-[var(--bank-line)] bg-white p-1">
                  <img
                    src={activeConfig.studioImageUrl}
                    alt={activeConfig.cardTitle}
                    width={120}
                    height={90}
                    loading="lazy"
                    decoding="async"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h3
                    id="quick-loan-modal-title"
                    className="text-[17px] sm:text-[21px] font-extrabold leading-snug text-[var(--bank-navy-deep)]"
                  >
                    {activeConfig.modalHeading}
                  </h3>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--bank-navy)] leading-snug tabular-nums">
                    Hạn mức {activeConfig.limitBadge.toLowerCase()} • Giải ngân 15 phút
                  </p>
                </div>
              </div>

              {/* Symmetrical 5-Category Quick Switcher */}
              <div
                role="group"
                aria-label="Chọn danh mục tài sản cầm cố"
                className="mt-2 grid grid-cols-6 sm:grid-cols-5 gap-1.5"
              >
                {STUDIO_ASSET_CATEGORIES.map((cat, idx) => {
                  const selected = cat.code === assetCategory;
                  const mobileSpan =
                    idx < 3 ? 'col-span-2 sm:col-span-1' : 'col-span-3 sm:col-span-1';
                  return (
                    <button
                      key={cat.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleCategorySwitch(cat.code)}
                      className={`bank-focus ${mobileSpan} min-h-[44px] rounded-xl border px-2 py-1 text-sm font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        selected
                          ? 'border-[#D5B35C] bg-[#D5B35C] text-black'
                          : 'border-[var(--bank-line-strong)] bg-white text-[var(--bank-navy-ink)] hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-cobalt)]'
                      }`}
                    >
                      {cat.shortTabLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2 space-y-2 sm:mt-3 sm:space-y-2.5 pb-2">
              {/* Primary Field 1: Vehicle / Phone / Device Specific Model */}
              <div>
                <label
                  htmlFor="qlm-device-input"
                  className="block text-sm font-bold text-[#101828]"
                >
                  {activeConfig.deviceInputLabel}
                </label>
                <input
                  ref={deviceInputRef}
                  id="qlm-device-input"
                  type="text"
                  aria-required="true"
                  maxLength={160}
                  value={deviceInput}
                  onChange={(e) => {
                    setDeviceInput(e.target.value);
                    if (errorMsg) {
                      setErrorMsg(null);
                      setIsDuplicateError(false);
                    }
                  }}
                  placeholder={activeConfig.devicePlaceholder}
                  className="bank-focus mt-1 min-h-[44px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-white px-3.5 py-2 text-base font-medium text-[#101828] placeholder:text-[#667085] focus:border-[var(--bank-cobalt)] focus:outline-none"
                />

                {/* 1-Tap Popular Model Chips — 2x2 grid on mobile, flex-wrap on sm+ */}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
                  <span className="hidden sm:inline text-sm font-semibold text-[#4F566B] mr-0.5">
                    Chọn nhanh:
                  </span>
                  {activeConfig.popularModels.map((presetModel) => {
                    const activeChip = deviceInput.trim() === presetModel;
                    return (
                      <button
                        key={presetModel}
                        type="button"
                        onClick={() => {
                          setDeviceInput(presetModel);
                          setErrorMsg(null);
                          setIsDuplicateError(false);
                          phoneInputRef.current?.focus({ preventScroll: true });
                        }}
                        className={`bank-focus min-h-[44px] rounded-xl border px-2.5 sm:px-3 py-1 text-sm font-semibold text-center whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                          activeChip
                            ? 'border-[#D5B35C] bg-[#D5B35C] text-black'
                            : 'border-[var(--bank-line)] bg-[var(--bank-tint)] text-[var(--bank-navy)] hover:border-[var(--bank-cobalt)]'
                        }`}
                      >
                        {presetModel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Field 2: Phone Number + Optional Name */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:gap-2.5">
                <div className="min-w-0 sm:col-span-7">
                  <label
                    htmlFor="qlm-phone"
                    className="mb-1 block text-sm font-bold text-[#101828]"
                  >
                    Số điện thoại nhận báo giá (Gọi / Zalo) *
                  </label>
                  <input
                    ref={phoneInputRef}
                    id="qlm-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    aria-required="true"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (errorMsg) {
                        setErrorMsg(null);
                        setIsDuplicateError(false);
                      }
                    }}
                    placeholder="Nhập SĐT 10 số (VD: 0909 xxx xxx)"
                    className="bank-focus min-h-[44px] sm:min-h-[46px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-white px-3.5 py-2 text-base font-bold text-[#101828] placeholder:font-normal placeholder:text-[#667085] focus:border-[var(--bank-cobalt)] focus:outline-none vnd-num"
                  />
                </div>

                <div className="min-w-0 sm:col-span-5">
                  <label
                    htmlFor="qlm-name"
                    className="mb-1 block text-sm font-semibold text-[#4F566B]"
                  >
                    Tên xưng hô (tùy chọn)
                  </label>
                  <input
                    id="qlm-name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Anh Minh / Chị Lan..."
                    className="bank-focus min-h-[44px] sm:min-h-[46px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-[var(--bank-tint)] px-3.5 py-2 text-base text-[#101828] placeholder:text-[#667085] focus:border-[var(--bank-cobalt)] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* 2-Column Loan Amount & Appointment Mode */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:gap-2.5">
                <div className="min-w-0 sm:col-span-6">
                  <label
                    htmlFor="qlm-amount"
                    className="mb-1 block text-sm font-semibold text-[#4F566B]"
                  >
                    Mức vay dự kiến
                  </label>
                  <select
                    id="qlm-amount"
                    value={estimatedLoanVnd}
                    onChange={(e) => setEstimatedLoanVnd(e.target.value)}
                    className="bank-focus min-h-[44px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-[var(--bank-tint)] pl-3 pr-8 py-2 text-base font-bold text-[var(--bank-navy)] focus:border-[var(--bank-cobalt)] focus:bg-white focus:outline-none tabular-nums"
                  >
                    {activeConfig.quickLoanPresets.map((preset) => (
                      <option key={preset.vnd} value={preset.vnd}>
                        ~ {preset.label}
                      </option>
                    ))}
                    {!activeConfig.quickLoanPresets.some(
                      (p) => p.vnd === estimatedLoanVnd,
                    ) && (
                      <option value={estimatedLoanVnd}>
                        {safeFormatVnd(estimatedLoanVnd, `${estimatedLoanVnd} đ`)}
                      </option>
                    )}
                  </select>
                </div>

                <div className="min-w-0 sm:col-span-6">
                  <span className="mb-1 block text-sm font-semibold text-[#4F566B]">
                    Hình thức hẹn gặp
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={appraisalMode === AppraisalMode.DOORSTEP}
                      onClick={() => setAppraisalMode(AppraisalMode.DOORSTEP)}
                      className={`bank-focus flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-sm font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        appraisalMode === AppraisalMode.DOORSTEP
                          ? 'border-[#D5B35C] bg-[#D5B35C] text-black'
                          : 'border-[var(--bank-line-strong)] bg-white text-[var(--bank-navy-ink)] hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-cobalt)]'
                      }`}
                    >
                      <Home className="hidden sm:inline h-3.5 w-3.5 shrink-0" />
                      <span>Tận nơi</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={appraisalMode === AppraisalMode.AT_BRANCH}
                      onClick={() => setAppraisalMode(AppraisalMode.AT_BRANCH)}
                      className={`bank-focus flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-sm font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        appraisalMode === AppraisalMode.AT_BRANCH
                          ? 'border-[#D5B35C] bg-[#D5B35C] text-black'
                          : 'border-[var(--bank-line-strong)] bg-white text-[var(--bank-navy-ink)] hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-cobalt)]'
                      }`}
                    >
                      <MapPin className="hidden sm:inline h-3.5 w-3.5 shrink-0" />
                      <span>Tại PGD</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Storefront Selector (#qlm-branch) — single canonical location + Saigon doorstep note */}
              <div className="min-w-0">
                <label
                  htmlFor="qlm-branch"
                  className="mb-1 block text-sm font-semibold text-[#4F566B]"
                >
                  {appraisalMode === AppraisalMode.DOORSTEP
                    ? 'Cửa hàng điều phối tận nơi các quận TP.HCM'
                    : 'Địa chỉ cửa hàng tiếp nhận hỗ trợ'}
                </label>
                <select
                  id="qlm-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="bank-focus min-h-[44px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-[var(--bank-tint)] pl-3 pr-8 py-2 text-sm sm:text-[15px] font-semibold text-[#101828] focus:border-[var(--bank-cobalt)] focus:bg-white focus:outline-none"
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name.includes('446 Bà Hạt')
                        ? `${BRAND_446.brandName} — ${branch.address}`
                        : `${branch.name} — ${branch.address}`}
                    </option>
                  ))}
                </select>
                {appraisalMode === AppraisalMode.DOORSTEP && (
                  <p className="mt-1 text-sm font-medium text-[#4F566B]">
                    Chuyên viên hỗ trợ thẩm định &amp; giải ngân tận nơi các quận trong TP.HCM (Sài Gòn).
                  </p>
                )}
              </div>

              {/* Affirmative Decree 13/2023/NĐ-CP consent checkbox (default unchecked) */}
              <div className="flex min-h-[44px] items-start gap-2.5 rounded-xl border border-[var(--bank-line)] bg-[var(--bank-tint)] px-3 py-2">
                <input
                  ref={consentInputRef}
                  id="qlm-consent-nd13"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => {
                    setConsentAccepted(e.target.checked);
                    if (errorMsg) {
                      setErrorMsg(null);
                      setIsDuplicateError(false);
                    }
                  }}
                  className="bank-focus mt-0.5 h-[20px] w-[20px] shrink-0 cursor-pointer rounded accent-[var(--bank-navy)]"
                />
                <label
                  htmlFor="qlm-consent-nd13"
                  className="cursor-pointer text-sm leading-snug text-[#334155]"
                >
                  Tôi đồng ý để {BRAND_446.brandName} liên hệ tư vấn và bảo vệ dữ liệu cá nhân theo{' '}
                  <Link
                    href="/chinh-sach-bao-mat"
                    onClick={() => setOpen(false)}
                    className="font-bold text-[var(--bank-navy)] underline underline-offset-2 hover:text-[var(--bank-cobalt)]"
                  >
                    Chính sách bảo mật (NĐ 13/2023)
                  </Link>
                  .
                </label>
              </div>
            </div>

            {/* Sticky submit footer inside scrollable modal card — always visible on 375x800 / 390x844 */}
            <div className="sticky bottom-0 z-10 -mx-3 sm:-mx-5 border-t border-[var(--bank-line)] bg-white/98 px-3 py-2.5 sm:px-5 sm:py-3 backdrop-blur-xs">
              {errorMsg && (
                <div
                  role="alert"
                  className="mb-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-[#B82912]"
                >
                  <p>{errorMsg}</p>
                  {isDuplicateError && (
                    <div className="mt-2 pt-2 border-t border-red-200/70 flex flex-wrap items-center gap-2">
                      <span className="text-[#4F566B] font-medium">Cần hỗ trợ ngay?</span>
                      <a
                        href={BRAND_446.hotlineTelHref}
                        className="bank-focus inline-flex min-h-[44px] items-center gap-1.5 font-bold text-[#C2342B] hover:text-[#9E241C] underline vnd-num"
                      >
                        <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                        <span>Gọi {BRAND_446.hotlinePrimary} ngay</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="bank-btn bank-btn-primary bank-focus min-h-[48px] py-2.5 w-full disabled:opacity-60 disabled:cursor-not-allowed whitespace-normal"
              >
                {submitting
                  ? 'Đang gửi thông tin của Quý khách...'
                  : 'Đăng ký SĐT — Nhận báo giá sau 3 phút'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
