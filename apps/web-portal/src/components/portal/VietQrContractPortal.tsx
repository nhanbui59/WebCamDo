'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  QrCode,
  ShieldCheck,
  Search,
  Copy,
  Check,
  Lock,
  Building2,
  CalendarClock,
  FileText,
  RefreshCw,
  PhoneCall,
  MessageCircle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  BRAND_446,
  ContractStatus,
  type CustomerContractLookupDto,
} from '@webcamdo/contracts';
import { getPortalCustomerContractBadge } from '@webcamdo/ui/portal';
import { formatVnd, renderQrCodeSvg } from '@webcamdo/ui';
import { postContractLookup } from '@/lib/portal-api';

const BANK_DISPLAY_BY_BIN: Readonly<Record<string, string>> = {
  '970416': 'Ngân hàng TMCP Á Châu (ACB) • Napas 24/7',
  '970422': 'Ngân hàng TMCP Quân Đội (MB Bank) • Napas 24/7',
  '970436': 'Ngân hàng TMCP Ngoại thương (Vietcombank) • Napas 24/7',
};

const SETTLED_STATUSES = new Set<ContractStatus>([
  ContractStatus.REDEEMED,
  ContractStatus.LIQUIDATED,
  ContractStatus.CANCELLED,
]);

function formatDisplayDateVn(raw: string): string {
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return raw;
}

function parseSafeBigInt(raw: string | undefined): bigint {
  if (!raw) {
    return 0n;
  }
  const cleaned = raw.trim();
  if (!/^-?\d+$/.test(cleaned)) {
    return 0n;
  }
  try {
    return BigInt(cleaned);
  } catch {
    return 0n;
  }
}

/** 11 — clipboard fallback for insecure contexts (document.execCommand deprecated path). */
function legacyCopyToClipboard(value: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface LookupCredentials {
  readonly contractCode: string;
  readonly phoneLast4: string;
}

export function VietQrContractPortal() {
  const [contractCode, setContractCode] = useState('');
  const [phoneLast4, setPhoneLast4] = useState('');
  const [lastLookupCreds, setLastLookupCreds] = useState<LookupCredentials | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusNoticeTone, setStatusNoticeTone] = useState<'updated' | 'unchanged'>('unchanged');
  const [contract, setContract] = useState<CustomerContractLookupDto | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  const isSettledContract =
    contract !== null && SETTLED_STATUSES.has(contract.status);
  const hasDueBalance =
    contract !== null &&
    !isSettledContract &&
    (parseSafeBigInt(contract.currentPeriodTotalDueVnd) > 0n ||
      parseSafeBigInt(contract.redemptionTotalDueVnd) > 0n);

  const canRenderVietQr = Boolean(
    contract &&
      !isSettledContract &&
      hasDueBalance &&
      contract.vietQrEnabled &&
      contract.vietQrDynamicPayload &&
      contract.vietQrDynamicPayload.trim().length > 0,
  );

  const localVietQrSvg = useMemo(() => {
    if (!contract || !canRenderVietQr) {
      return null;
    }
    try {
      const rawPayload = contract.vietQrDynamicPayload?.trim() ?? '';
      if (!rawPayload.startsWith('000201') || /^https?:/i.test(rawPayload)) {
        return null;
      }
      return renderQrCodeSvg(rawPayload, {
        marginModules: 2,
        darkColor: '#0F172A',
        lightColor: '#FFFFFF',
      });
    } catch {
      return null;
    }
  }, [contract, canRenderVietQr]);

  async function runLookup(code: string, last4: string, isRefresh = false) {
    const cleanCode = code.trim().toUpperCase();
    const cleanLast4 = last4.replace(/\D/g, '').slice(-4);
    if (!cleanCode || cleanLast4.length !== 4) {
      setLookupError('Vui lòng nhập Mã hợp đồng và đúng 4 chữ số cuối số điện thoại đăng ký.');
      return;
    }

    const previousSnapshot = contract;
    setLookupError(null);
    setStatusNotice(null);
    setLoadingLookup(true);
    try {
      const result = await postContractLookup({
        contractCode: cleanCode,
        phoneLast4: cleanLast4,
      });
      setContract(result);
      setLastLookupCreds({ contractCode: cleanCode, phoneLast4: cleanLast4 });

      if (isRefresh) {
        const hasContractChanged =
          !previousSnapshot ||
          previousSnapshot.contractCode !== result.contractCode ||
          previousSnapshot.dueDateVn !== result.dueDateVn ||
          previousSnapshot.status !== result.status ||
          previousSnapshot.outstandingPrincipalVnd !== result.outstandingPrincipalVnd ||
          previousSnapshot.currentPeriodTotalDueVnd !== result.currentPeriodTotalDueVnd ||
          previousSnapshot.redemptionTotalDueVnd !== result.redemptionTotalDueVnd;

        if (hasContractChanged) {
          setStatusNoticeTone('updated');
          setStatusNotice(
            `Đã ghi nhận cập nhật mới trên sổ cái ${BRAND_446.brandName} cho hợp đồng ${result.contractCode}.`,
          );
        } else {
          setStatusNoticeTone('unchanged');
          setStatusNotice(
            'Chưa ghi nhận giao dịch mới — hệ thống tự động cập nhật ngay khi ngân hàng báo Có',
          );
        }
      }
    } catch (err) {
      if (!isRefresh) {
        setContract(null);
        setLastLookupCreds(null);
      }
      setLookupError(
        err instanceof Error
          ? err.message
          : 'Không tìm thấy hợp đồng khớp thông tin xác thực.',
      );
    } finally {
      setLoadingLookup(false);
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void runLookup(contractCode, phoneLast4, false);
  }

  function handleRefreshStatus() {
    if (!contract) {
      return;
    }
    const targetCode = lastLookupCreds?.contractCode ?? contract.contractCode;
    const targetLast4 = lastLookupCreds?.phoneLast4 ?? phoneLast4;
    void runLookup(targetCode, targetLast4, true);
  }

  async function copyText(key: string, value: string) {
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      copied = legacyCopyToClipboard(value);
    }

    if (copied) {
      setCopyNotice(null);
      setCopiedField(key);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === key ? null : curr));
      }, 2000);
    } else {
      setCopiedField(null);
      setCopyNotice(
        'Không sao chép được tự động — vui lòng chép thủ công số tài khoản VA và nội dung chuyển khoản.',
      );
      window.setTimeout(() => setCopyNotice(null), 4000);
    }
  }

  const statusBadge = contract
    ? getPortalCustomerContractBadge(contract.status)
    : null;

  return (
    <main className="bg-[#F5F7FB]">
      {/* Dark Obsidian + Gold Hero */}
      <section className="bank-hero">
        <div className="relative z-10 mx-auto max-w-6xl px-4 pt-12 pb-14 sm:px-6 sm:pt-14 sm:pb-16 lg:px-8">
          <div className="inline-flex items-center gap-2.5 text-sm font-bold text-[#FFE082]">
            <span className="h-[18px] w-[3px] shrink-0 rounded-full bg-[#FFE082]" aria-hidden="true" />
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFE082]" />
            <span>Bảo mật danh tính 2 lớp • Ẩn số CCCD &amp; SĐT đầy đủ</span>
          </div>
          <h1 className="mt-3 max-w-3xl text-[28px] font-extrabold leading-[1.15] tracking-[-0.02em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.4)] text-balance sm:text-[34px]">
            Tra cứu hợp đồng &amp; Kiểm tra dư nợ cầm cố minh bạch
          </h1>
          <p className="mt-2.5 max-w-3xl text-base leading-[1.55] text-[#F3ECE0]">
            Nhập Mã hợp đồng cầm cố cùng 4 chữ số cuối số điện thoại đăng ký để xem
            dư nợ gốc, chi tiết lãi &amp; phí gia hạn kỳ này và tổng tất toán chuộc tài sản hôm nay.
          </p>
          <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-bold text-[#FFE082]">Tra cứu dư nợ bảo mật</span>
            <span className="text-[20px] font-extrabold leading-snug text-white tabular-nums">
              • Hạch toán tách bạch từng khoản
            </span>
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6 sm:pt-10 sm:pb-16 lg:px-8">
        {/* Lookup Form Card */}
        <div className="bank-card relative z-10 p-5 sm:p-7">
          <form
            onSubmit={handleFormSubmit}
            noValidate
            autoComplete="off"
            className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="min-w-0 sm:col-span-7 lg:col-span-5">
              <label
                htmlFor="lookup-contract-code"
                className="mb-1.5 block text-sm font-bold text-[#0F172A]"
              >
                Mã hợp đồng cầm cố
              </label>
              <input
                id="lookup-contract-code"
                type="text"
                autoComplete="off"
                maxLength={32}
                aria-required="true"
                value={contractCode}
                onChange={(e) => setContractCode(e.target.value.toUpperCase())}
                placeholder="VD: HD-446-XXXX"
                className="bank-focus min-h-[48px] w-full rounded-xl border border-[#C9D4E5] bg-white px-4 py-2.5 text-base font-bold text-[#0F172A] uppercase tabular-nums transition-colors duration-150 focus:border-[var(--bank-cobalt)] focus:outline-none"
              />
            </div>

            <div className="min-w-0 sm:col-span-5 lg:col-span-4">
              <label
                htmlFor="lookup-phone-last4"
                className="mb-1.5 block text-sm font-bold text-[#0F172A]"
              >
                4 số cuối điện thoại đăng ký
              </label>
              <input
                id="lookup-phone-last4"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                aria-required="true"
                value={phoneLast4}
                onChange={(e) =>
                  setPhoneLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="Nhập 4 số cuối SĐT"
                className="bank-focus min-h-[48px] w-full rounded-xl border border-[#C9D4E5] bg-white px-4 py-2.5 text-base font-bold text-[#0F172A] tabular-nums transition-colors duration-150 focus:border-[var(--bank-cobalt)] focus:outline-none"
              />
            </div>

            <div className="min-w-0 sm:col-span-12 lg:col-span-3">
              <button
                type="submit"
                disabled={loadingLookup}
                className="bank-btn bank-btn-primary bank-focus min-h-[48px] py-2.5 w-full cursor-pointer disabled:opacity-60"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span>{loadingLookup ? 'Đang tra cứu...' : 'Tra cứu dư nợ'}</span>
              </button>
            </div>
          </form>

          {lookupError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-[#B82912]"
            >
              {lookupError}
            </div>
          )}

          {statusNotice && (
            <div
              role="status"
              className={`mt-4 rounded-xl px-4 py-3 text-sm font-semibold ${
                statusNoticeTone === 'updated'
                  ? 'border border-[#86EFAC] bg-[#F0FDF4] text-[#15803D]'
                  : 'border border-[#C9D4E5] bg-[#F8FAFC] text-[#334155]'
              }`}
            >
              {statusNotice}
            </div>
          )}
        </div>

        {/* Privacy-Masked Contract Statement + Payment Guidance / Dynamic VietQR */}
        {contract && statusBadge && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Left 7 Cols: Official Contract Statement Voucher */}
            <div className="bank-card p-5 sm:p-7 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E9F2] pb-4">
                <div className="min-w-0">
                  <span className="text-sm font-bold text-[var(--bank-navy)] tabular-nums">
                    Sao kê hợp đồng #{contract.contractCode}
                  </span>
                  <h2 className="mt-1 text-xl font-bold leading-snug text-[var(--bank-navy-ink)] sm:text-2xl">
                    Khách hàng: {contract.maskedCustomerName}
                  </h2>
                </div>
                <span
                  style={{
                    backgroundColor: statusBadge.bgHex,
                    color: statusBadge.textHex,
                  }}
                  className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-bold"
                >
                  {statusBadge.label}
                </span>
              </div>

              {/* Clean Hairline Metadata Grid */}
              <div className="grid grid-cols-1 gap-4 border-b border-dashed border-[#C9D4E5] py-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-[#4F566B]">
                    <FileText className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                    Tài sản cầm cố (đã che bảo mật)
                  </span>
                  <strong className="mt-1 block text-[15px] font-bold text-[#0F172A]">
                    {contract.maskedAssetSummary}
                  </strong>
                </div>

                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-[#4F566B]">
                    <Building2 className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                    Lưu giữ &amp; quản lý hồ sơ
                  </span>
                  <strong className="mt-1 block text-[15px] font-bold text-[#0F172A]">
                    {contract.branchName}
                  </strong>
                </div>
              </div>

              {/* Outstanding Balance Stat + Due Date */}
              <div className="grid grid-cols-1 gap-4 border-b border-[#E3E9F2] py-5 sm:grid-cols-2">
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-[#4F566B]">
                    Dư nợ gốc hiện tại
                  </span>
                  <strong className="bank-stat mt-1.5 block whitespace-nowrap text-[32px]">
                    {formatVnd(contract.outstandingPrincipalVnd)}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-[#4F566B]">
                    <CalendarClock className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                    Ngày đến hạn kỳ này
                  </span>
                  <strong className="mt-1.5 block whitespace-nowrap text-[26px] font-extrabold tracking-[-0.02em] text-[var(--bank-navy-ink)] tabular-nums">
                    {formatDisplayDateVn(contract.dueDateVn)}
                  </strong>
                </div>
              </div>

              {/* Separated Ledger Charge Breakdown */}
              <div className="mt-5">
                <h3 className="text-base font-bold text-[var(--bank-navy-ink)]">
                  Chi tiết nghĩa vụ thanh toán kỳ hiện tại (hạch toán tách bạch)
                </h3>
                <div className="mt-2 text-[15px] tabular-nums">
                  <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#C9D4E5] py-3">
                    <span className="min-w-0 text-[#334155]">
                      1. Lãi suất trong hạn (Điều 468 Bộ luật Dân sự)
                    </span>
                    <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                      {formatVnd(contract.breakdown.statutoryInterestVnd)}
                    </strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#C9D4E5] py-3">
                    <span className="min-w-0 text-[#334155]">
                      2. Phí dịch vụ thẩm định điều kiện vay
                    </span>
                    <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                      {formatVnd(contract.breakdown.appraisalFeeVnd)}
                    </strong>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#C9D4E5] py-3">
                    <span className="min-w-0 text-[#334155]">
                      3. Phí quản lý &amp; bảo quản tài sản niêm phong
                    </span>
                    <strong className="shrink-0 whitespace-nowrap font-bold text-[#0F172A]">
                      {formatVnd(contract.breakdown.storageFeeVnd)}
                    </strong>
                  </div>
                  {parseSafeBigInt(contract.breakdown.overduePenaltyVnd) > 0n && (
                    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#C9D4E5] py-3">
                      <span className="min-w-0 font-semibold text-[#B82912]">
                        4. Phí quá hạn phát sinh (Điều 468 BLDS)
                      </span>
                      <strong className="shrink-0 whitespace-nowrap font-bold text-[#B82912]">
                        {formatVnd(contract.breakdown.overduePenaltyVnd)}
                      </strong>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between gap-3 border-t-2 border-[var(--bank-navy)] pt-4 pb-2">
                    <span className="min-w-0 font-bold text-[var(--bank-navy)]">
                      Tổng đóng lãi &amp; phí gia hạn kỳ này
                    </span>
                    <strong className="shrink-0 whitespace-nowrap text-xl font-extrabold text-[#C2342B] tabular-nums sm:text-[22px]">
                      {formatVnd(contract.currentPeriodTotalDueVnd)}
                    </strong>
                  </div>

                  <div className="flex items-baseline justify-between gap-3 border-t border-dashed border-[#C9D4E5] pt-3 pb-1">
                    <span className="min-w-0 font-bold text-[#0F172A]">
                      Tổng tất toán chuộc tài sản hôm nay
                    </span>
                    <strong className="shrink-0 whitespace-nowrap text-xl font-extrabold text-[var(--bank-navy-ink)] tabular-nums sm:text-[22px]">
                      {formatVnd(contract.redemptionTotalDueVnd)}
                    </strong>
                  </div>
                </div>
              </div>

              {contract.liquidationLocked && (
                <p className="mt-4 flex items-start gap-2 border-t border-[#E3E9F2] pt-3 text-sm font-medium text-[var(--bank-navy)]">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Trạng thái bảo vệ tài sản: Đã khóa niêm phong an toàn, không nằm trong
                    danh sách thanh lý.
                  </span>
                </p>
              )}
            </div>

            {/* Right 5 Cols: Settled Notice / Maintenance Guidance / Dynamic Napas VietQR */}
            <div className="bank-card p-5 sm:p-6 lg:col-span-5">
              {isSettledContract || !hasDueBalance ? (
                <div>
                  <div className="flex items-center gap-3 border-b border-[#E3E9F2] pb-4">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#DCFCE7] text-[#15803D]">
                      <CheckCircle2 className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[var(--bank-navy-ink)]">
                        Hợp đồng đã hoàn tất nghĩa vụ thanh toán
                      </h3>
                      <p className="text-sm font-medium text-[#4F566B]">
                        Không phát sinh mã thanh toán trực tuyến
                      </p>
                    </div>
                  </div>

                  <p className="mt-4 text-[15px] leading-relaxed text-[#334155]">
                    Hợp đồng <strong>#{contract.contractCode}</strong> hiện ở trạng thái{' '}
                    <strong>{statusBadge.label}</strong> và không còn số dư cần đóng lãi trực tuyến.
                    Nếu cần hỗ trợ chứng từ tất toán hoặc bàn giao tài sản, Quý khách vui lòng liên hệ
                    trực tiếp Phòng Giao Dịch quản lý hồ sơ.
                  </p>

                  <button
                    type="button"
                    disabled={loadingLookup}
                    onClick={handleRefreshStatus}
                    className="bank-btn bank-btn-ghost bank-focus mt-5 min-h-[48px] py-2.5 w-full cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 shrink-0 ${loadingLookup ? 'animate-spin' : ''}`} />
                    <span className="text-center">
                      {loadingLookup
                        ? 'Đang kiểm tra sổ cái...'
                        : 'Làm mới trạng thái thanh toán'}
                    </span>
                  </button>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <a
                      href={BRAND_446.hotlineTelHref}
                      className="bank-btn bank-btn-accent bank-focus min-h-[48px] py-2.5 vnd-num whitespace-nowrap"
                    >
                      <PhoneCall className="h-4 w-4 shrink-0" />
                      <span>Gọi {BRAND_446.hotlinePrimary}</span>
                    </a>
                    <a
                      href={BRAND_446.zaloUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bank-focus inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0068FF] px-4 py-2.5 text-sm font-extrabold text-white transition-colors duration-150 hover:bg-[#0052CC] whitespace-nowrap"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                      <span>Zalo hỗ trợ</span>
                    </a>
                  </div>
                </div>
              ) : !canRenderVietQr ? (
                /* Owner Decision #2: Hide QR, bank name, and account numbers when vietQrEnabled is false */
                <div>
                  <div className="flex items-center gap-3 border-b border-[#E3E9F2] pb-4">
                    <span className="bank-tint-sq is-gold" aria-hidden="true">
                      <Info className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[var(--bank-navy-ink)]">
                        Hướng dẫn đóng lãi &amp; tất toán chính thức
                      </h3>
                      <p className="text-sm font-semibold text-[#8B5E00]">
                        Tạm bảo trì kênh VietQR trực tuyến
                      </p>
                    </div>
                  </div>

                  <p className="mt-4 rounded-xl border border-[#E8E0CC] bg-[#FBF7EE] p-4 text-[15px] font-medium leading-relaxed text-[#1F2937]">
                    Thanh toán trực tuyến VietQR đang tạm bảo trì cập nhật tài khoản thụ hưởng —
                    Quý khách vui lòng đóng lãi/tất toán trực tiếp tại Phòng Giao Dịch hoặc liên hệ
                    Hotline <strong className="vnd-num whitespace-nowrap">{BRAND_446.hotlinePrimary}</strong> để được
                    hướng dẫn chính thức.
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <a
                      href={BRAND_446.hotlineTelHref}
                      className="bank-btn bank-btn-accent bank-focus min-h-[48px] py-2.5 vnd-num whitespace-nowrap"
                    >
                      <PhoneCall className="h-4 w-4 shrink-0" />
                      <span>Gọi {BRAND_446.hotlinePrimary}</span>
                    </a>
                    <a
                      href={BRAND_446.zaloUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bank-focus inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0068FF] px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_4px_12px_rgba(0,104,255,0.28)] transition-colors duration-150 hover:bg-[#0052CC] whitespace-nowrap"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0 fill-white text-white" />
                      <span>Zalo {BRAND_446.hotlinePrimary}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={loadingLookup}
                    onClick={handleRefreshStatus}
                    className="bank-btn bank-btn-ghost bank-focus mt-3 min-h-[48px] py-2.5 w-full cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 shrink-0 ${loadingLookup ? 'animate-spin' : ''}`} />
                    <span className="text-center">
                      {loadingLookup
                        ? 'Đang kiểm tra sổ cái...'
                        : 'Làm mới trạng thái thanh toán'}
                    </span>
                  </button>
                </div>
              ) : (
                /* Enabled VietQR Mode (when server enables VIETQR_PAYMENTS_ENABLED=true + dynamic payload) */
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E9F2] pb-4">
                    <div className="inline-flex min-w-0 items-center gap-2.5 text-[var(--bank-navy-ink)]">
                      <span className="bank-tint-sq" aria-hidden="true">
                        <QrCode className="h-5 w-5" />
                      </span>
                      <span className="text-base font-bold">
                        Mã thanh toán Napas VietQR 24/7
                      </span>
                    </div>
                    <span className="whitespace-nowrap text-sm font-bold text-[#15803D]">
                      Đối soát tự động
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col items-center">
                    <div className="flex min-h-[224px] min-w-[224px] items-center justify-center rounded-2xl border border-[#E3E9F2] bg-white p-3">
                      {localVietQrSvg ? (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox={`0 0 ${localVietQrSvg.viewBoxSize} ${localVietQrSvg.viewBoxSize}`}
                          shapeRendering="crispEdges"
                          role="img"
                          aria-label={`Mã VietQR Napas 24/7 hợp đồng ${contract.contractCode}`}
                          className="h-[216px] w-[216px]"
                        >
                          <title>{`Mã VietQR Napas 24/7 hợp đồng ${contract.contractCode}`}</title>
                          <rect width="100%" height="100%" fill="#FFFFFF" />
                          <path d={localVietQrSvg.pathData} fill="#0F172A" />
                        </svg>
                      ) : (
                        <div className="flex h-[200px] w-[200px] flex-col items-center justify-center gap-2 px-3 text-center">
                          <QrCode className="h-12 w-12 text-[var(--bank-navy)]" />
                          <span className="text-sm font-semibold text-[#334155]">
                            Vui lòng chuyển khoản theo đúng Số tài khoản VA và Nội dung bên dưới
                          </span>
                        </div>
                      )}
                    </div>
                    <span className="mt-2.5 text-center text-sm font-medium text-[#4F566B]">
                      Mã QR chuẩn EMVCo Napas tạo trực tiếp trên thiết bị — tự động điền đúng số tiền &amp; nội dung
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-dashed divide-[#C9D4E5] border-t border-dashed border-[#C9D4E5] pt-3 text-sm tabular-nums">
                    <div className="py-2.5">
                      <span className="block text-sm text-[#4F566B]">
                        Ngân hàng thụ hưởng (BIN {contract.vietQrBankBin})
                      </span>
                      <strong className="mt-0.5 block text-[15px] font-bold text-[#0F172A]">
                        {BANK_DISPLAY_BY_BIN[contract.vietQrBankBin] ??
                          `Ngân hàng liên kết Napas (BIN ${contract.vietQrBankBin})`}
                      </strong>
                    </div>

                    <div className="flex flex-col items-start justify-between gap-2.5 py-2.5 min-[400px]:flex-row min-[400px]:items-center">
                      <div className="min-w-0">
                        <span className="block text-sm text-[#4F566B]">
                          Số tài khoản định danh VA
                        </span>
                        <strong className="mt-0.5 block text-base font-extrabold text-[var(--bank-navy)]">
                          {contract.vietQrAccountNo}
                        </strong>
                        <span className="block text-sm font-medium text-[#334155]">
                          {contract.vietQrAccountName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText('accountNo', contract.vietQrAccountNo)
                        }
                        className="bank-btn bank-btn-ghost bank-focus min-h-[44px] py-2 shrink-0 cursor-pointer"
                      >
                        {copiedField === 'accountNo' ? (
                          <>
                            <Check className="h-4 w-4 shrink-0 text-[#15803D]" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4 shrink-0" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-col items-start justify-between gap-2.5 py-2.5 min-[400px]:flex-row min-[400px]:items-center">
                      <div className="min-w-0">
                        <span className="block text-sm text-[#4F566B]">
                          Nội dung chuyển khoản tự động đối soát
                        </span>
                        <strong className="mt-0.5 block break-words text-[15px] font-bold text-[#0F172A]">
                          {contract.vietQrTransferMemo}
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText('memo', contract.vietQrTransferMemo)
                        }
                        className="bank-btn bank-btn-ghost bank-focus min-h-[44px] py-2 shrink-0 cursor-pointer"
                      >
                        {copiedField === 'memo' ? (
                          <>
                            <Check className="h-4 w-4 shrink-0 text-[#15803D]" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4 shrink-0" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {copyNotice && (
                    <p
                      role="alert"
                      className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-[#B82912]"
                    >
                      {copyNotice}
                    </p>
                  )}

                  <p className="mt-3 border-t border-[#E3E9F2] pt-3 text-sm text-[#4F566B]">
                    Hệ thống tự động gạch nợ qua Webhook Ngân hàng Napas 24/7 sau khi
                    Quý khách hoàn tất chuyển khoản.
                  </p>

                  <button
                    type="button"
                    disabled={loadingLookup}
                    onClick={handleRefreshStatus}
                    className="bank-btn bank-btn-primary bank-focus mt-4 min-h-[48px] py-2.5 w-full cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 shrink-0 ${loadingLookup ? 'animate-spin' : ''}`} />
                    <span className="text-center">
                      {loadingLookup
                        ? 'Đang kiểm tra sổ cái...'
                        : 'Làm mới trạng thái thanh toán'}
                    </span>
                  </button>

                  <p className="mt-3 flex flex-wrap items-center justify-center gap-1 text-center text-sm text-[#4F566B]">
                    <span>Hỗ trợ đối soát thanh toán: Tổng đài CSKH</span>
                    <a
                      href={BRAND_446.cskhTelHref}
                      className="bank-focus inline-flex min-h-[44px] items-center whitespace-nowrap px-1 font-bold text-[var(--bank-navy)] tabular-nums hover:text-[var(--bank-cobalt)]"
                    >
                      {BRAND_446.cskhSecondary}
                    </a>
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
