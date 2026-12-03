'use client';

import { useMemo } from 'react';
import { BRAND_446, type PawnContractDetailDto } from '@webcamdo/contracts';
import {
  VndMoney,
  calculatePeriodCharges,
  formatVndInWords,
} from '@webcamdo/financial-engine';
import { formatVnd, renderQrCodeSvg } from '@webcamdo/ui';
import { getContractStatusBadge, getCustodyStateBadge } from '@webcamdo/ui/pos';
import {
  DISBURSEMENT_CHANNEL_LABELS,
  compute150PercentInsuranceVnd,
  formatDateVn,
  getAssetCategoryLabel,
} from '@/lib/pos-constants';
import { Lock, Printer, ShieldCheck } from 'lucide-react';

const BLANK_ADDRESS_PLACEHOLDER = '............................................................';

const VN_TIMESTAMP_FMT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function formatContractSignedAtVn(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return VN_TIMESTAMP_FMT.format(parsed);
}

export function PawnContractPrintSheet({
  contract,
  operatorName,
  verifiedKycChip = false,
  verifiedAssetSerial = false,
  onClose,
}: {
  readonly contract: PawnContractDetailDto;
  readonly operatorName: string;
  readonly verifiedKycChip?: boolean | undefined;
  readonly verifiedAssetSerial?: boolean | undefined;
  readonly onClose?: (() => void) | undefined;
}) {
  // Use `originalPrincipalVnd ?? principalVnd` so redeemed contracts still print original disbursed principal
  const disbursedPrincipalStr = contract.originalPrincipalVnd ?? contract.principalVnd;
  const principalMoney = VndMoney.of(disbursedPrincipalStr);
  const outstandingMoney = VndMoney.of(contract.outstandingPrincipalVnd ?? contract.principalVnd);
  const principalInWords = formatVndInWords(principalMoney);

  const charges = calculatePeriodCharges(
    principalMoney,
    contract.policySnapshot.cycleDays,
    contract.policySnapshot,
  );

  const insuranceCoverage = compute150PercentInsuranceVnd(disbursedPrincipalStr);
  const annualRatePct = (contract.policySnapshot.annualStatutoryInterestBps / 100).toFixed(2);
  const appraisalMonthlyPct = (contract.policySnapshot.monthlyAppraisalFeeBps / 100).toFixed(2);
  const storageMonthlyPct = (contract.policySnapshot.monthlyStorageFeeBps / 100).toFixed(2);
  const statusBadge = getContractStatusBadge(contract.status);
  const custodyBadge = getCustodyStateBadge(contract.custodyState);

  // Never fall back to company headquarters address when customerAddress is missing
  const customerAddressDisplay = contract.customerAddress?.trim()
    ? contract.customerAddress.trim()
    : BLANK_ADDRESS_PLACEHOLDER;

  // Only render VietQR block when server-configured `contract.vietQrPayment` is non-null
  const activeVietQr =
    contract.vietQrPayment && contract.vietQrPayment.staticPayload.trim().length > 0
      ? contract.vietQrPayment
      : null;

  // Render real scannable ISO/IEC 18004 QR SVG matrices locally via `renderQrCodeSvg`
  const sealQrSvg = useMemo(
    () =>
      renderQrCodeSvg(
        `CAMDO446|${contract.contractCode}|${contract.sealBarcode}|${contract.vaultBayCode}`,
        { marginModules: 1, darkColor: '#0F172A', lightColor: '#FFFFFF' },
      ),
    [contract.contractCode, contract.sealBarcode, contract.vaultBayCode],
  );

  const vietQrSvg = useMemo(() => {
    if (!activeVietQr) {
      return null;
    }
    return renderQrCodeSvg(activeVietQr.staticPayload, {
      marginModules: 1,
      darkColor: '#0F172A',
      lightColor: '#FFFFFF',
    });
  }, [activeVietQr]);

  return (
    <div className="space-y-5">
      {/* Bright Daylight Action Toolbar (Hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-4 sm:px-5 py-4 text-[#0F172A]">
        <div className="flex items-start gap-3 min-w-0">
          <ShieldCheck className="mt-0.5 h-6 w-6 text-[#0F3D91] shrink-0" />
          <div className="min-w-0">
            <p className="text-base font-extrabold text-[#0F172A]">
              Chứng từ Hợp đồng Cầm cố &amp; Tem Vỡ Niêm Phong QR ({contract.contractCode})
            </p>
            <p className="text-sm text-[#334155]">
              {activeVietQr
                ? 'Bản in A4 tích hợp mã QR niêm phong két sắt & mã VietQR định danh theo cấu hình Hội Sở.'
                : 'Bản in A4 tích hợp mã QR niêm phong két sắt & biểu phí minh bạch theo Bộ luật Dân sự.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="bank-btn bank-btn-accent px-4 text-sm"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>In Hợp Đồng &amp; Tem A4</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="bank-btn bank-btn-ghost px-4 text-sm"
            >
              Đóng bản in
            </button>
          )}
        </div>
      </div>

      {/* Printable Legal Contract Surface — Compacted for Clean Single-Page A4 Fit */}
      <div className="print-surface rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 text-[#0F172A] shadow-xs">
        {/* Official Legal Header */}
        <div className="grid grid-cols-1 gap-3 border-b-2 border-[#0F172A] pb-3.5 md:grid-cols-2 print:grid-cols-2 print:pb-2.5">
          <div className="min-w-0 space-y-0.5 break-words">
            <p className="text-sm font-extrabold text-[#0F3D91]">
              {BRAND_446.brandName} — Dịch vụ cầm cố uy tín TP.HCM
            </p>
            <p className="text-sm font-bold text-[#0F172A]">{BRAND_446.legalEntity}</p>
            <p className="text-sm text-[#334155]">Cửa hàng: {contract.branchName} ({BRAND_446.headquartersAddress})</p>
            <p className="text-sm text-[#334155] tabular-nums">
              Hotline / Zalo: <strong className="whitespace-nowrap">{BRAND_446.hotlinePrimary}</strong>
            </p>
          </div>
          <div className="min-w-0 text-left md:text-right print:text-right space-y-0.5 break-words">
            <p className="text-sm font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
            <p className="text-sm font-semibold underline underline-offset-4">
              Độc lập - Tự do - Hạnh phúc
            </p>
            <p className="pt-0.5 text-sm font-extrabold text-[#0F172A] tabular-nums">
              Mẫu: 446/HĐCC-ANTT • Mã HĐ:{' '}
              <span className="whitespace-nowrap">{contract.contractCode}</span>
            </p>
            <p className="text-sm text-[#475569] tabular-nums">
              Thời điểm ký (Giờ VN): {formatContractSignedAtVn(contract.createdAtIso)}
            </p>
          </div>
        </div>

        <div className="my-3.5 text-center print:my-2.5">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A] leading-snug print:text-lg">
            Hợp Đồng Cầm Cố Tài Sản &amp; Biên Bản Niêm Phong Két Sắt
          </h2>
          <p className="mt-0.5 text-sm text-[#475569]">
            (Tuân thủ Điều 309 – 316 &amp; Điều 468 Bộ luật Dân sự 2015; Nghị định 96/2016/NĐ-CP)
          </p>
        </div>

        {/* Two-Column Customer & Collateral Grid */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 print:grid-cols-2 print:gap-2.5">
          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 print:p-2.5">
            <h3 className="mb-2 border-b border-[#E2E8F0] pb-1.5 text-sm font-extrabold text-[#0F3D91]">
              {verifiedKycChip
                ? 'I. Bên cầm cố tài sản (Khách hàng — Đã đối chiếu CCCD chip)'
                : 'I. Bên cầm cố tài sản (Khách hàng)'}
            </h3>
            <dl className="space-y-1.5 text-sm print:space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Họ và tên:</dt>
                <dd className="min-w-0 text-right font-bold text-[#0F172A]">
                  {contract.customerName}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Số điện thoại:</dt>
                <dd className="font-bold tabular-nums whitespace-nowrap">
                  {contract.customerPhone}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Số CCCD định danh:</dt>
                <dd className="font-bold tabular-nums whitespace-nowrap">
                  {contract.customerCccdMasked}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Địa chỉ đăng ký:</dt>
                <dd className="min-w-0 break-words text-right font-medium text-[#0F172A]">
                  {customerAddressDisplay}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 print:p-2.5">
            <h3 className="mb-2 border-b border-[#E2E8F0] pb-1.5 text-sm font-extrabold text-[#0F3D91]">
              II. Đặc điểm tài sản &amp; trạng thái lưu kho niêm phong
            </h3>
            <dl className="space-y-1.5 text-sm print:space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Nhóm sản phẩm:</dt>
                <dd className="text-right font-bold text-[#0F172A]">
                  {getAssetCategoryLabel(contract.productCode)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Tên tài sản:</dt>
                <dd className="min-w-0 text-right font-bold text-[#0F172A]">
                  {contract.collateralDescription}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Số khung / Serial:</dt>
                <dd className="min-w-0 break-all text-right font-bold tabular-nums">
                  {contract.serialOrChassis}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[#475569]">Chốt ODO / Hiện trạng:</dt>
                <dd className="min-w-0 text-right font-medium text-[#0F172A]">
                  {contract.odoOrCondition}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Financial Policy Table + Money in Words */}
        <div className="print-no-break mt-3.5 overflow-hidden rounded-xl border border-[#CBD5E1] print:mt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2">
            <h3 className="text-sm font-extrabold text-[#0F3D91]">
              III. Cấu trúc khoản giải ngân &amp; biểu phí tách bạch (Phiên bản{' '}
              {contract.policySnapshot.policyVersion})
            </h3>
            <span className="text-sm font-bold text-emerald-800">
              Miễn phí phạt trả gốc trước hạn (tính tối thiểu{' '}
              {contract.policySnapshot.minimumChargeDays} ngày)
            </span>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0 sm:divide-x 2xl:grid-cols-4 print:grid-cols-4">
            <div className="flex flex-col justify-between p-3.5 sm:border-b 2xl:border-b-0 print:border-b-0 print:p-2.5 border-[#E2E8F0]">
              <p className="text-sm font-semibold text-[#475569]">Số tiền giải ngân (Gốc)</p>
              <div className="mt-1.5">
                <p className="text-lg font-extrabold text-[#0F3D91] tabular-nums whitespace-nowrap print:text-sm">
                  {formatVnd(principalMoney)}
                </p>
                <p className="mt-0.5 text-sm text-[#334155]">
                  {DISBURSEMENT_CHANNEL_LABELS[contract.disbursementChannel]}
                </p>
                {!outstandingMoney.equals(principalMoney) && (
                  <p className="mt-0.5 text-sm font-bold text-emerald-800 tabular-nums">
                    Dư nợ hiện tại: {formatVnd(outstandingMoney)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between p-3.5 sm:border-b 2xl:border-b-0 print:border-b-0 print:p-2.5 border-[#E2E8F0]">
              <p className="text-sm font-semibold text-[#475569]">
                Lãi BLDS ({annualRatePct}%/năm)
              </p>
              <div className="mt-1.5">
                <p className="text-base font-extrabold text-[#0F172A] tabular-nums whitespace-nowrap print:text-sm">
                  {formatVnd(charges.statutoryInterest)} / {contract.policySnapshot.cycleDays}N
                </p>
                <p className="mt-0.5 text-sm text-emerald-700 font-bold">
                  Tuân thủ trần &le; 20%/năm
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between p-3.5 print:p-2.5">
              <p className="text-sm font-semibold text-[#475569]">
                Phí TĐ ({appraisalMonthlyPct}%) &amp; Kho ({storageMonthlyPct}%)
              </p>
              <div className="mt-1.5">
                <p className="text-base font-extrabold text-[#0F172A] tabular-nums whitespace-nowrap print:text-sm">
                  {formatVnd(charges.appraisalFee.add(charges.storageFee))} / kỳ
                </p>
                <p className="mt-0.5 text-sm text-[#475569] tabular-nums">
                  TĐ: <span className="whitespace-nowrap">{formatVnd(charges.appraisalFee)}</span> •
                  Kho: <span className="whitespace-nowrap">{formatVnd(charges.storageFee)}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between bg-[#EEF4FF]/70 p-3.5 print:p-2.5">
              <p className="text-sm font-bold text-[#0F3D91]">
                Tổng đóng kỳ ({contract.policySnapshot.cycleDays} ngày)
              </p>
              <div className="mt-1.5">
                <p className="text-lg font-extrabold text-[#991B1B] tabular-nums whitespace-nowrap print:text-sm">
                  {formatVnd(charges.totalCharge)}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#0F172A] tabular-nums">
                  Kỳ kế tiếp:{' '}
                  <span className="whitespace-nowrap">{formatDateVn(contract.nextDueDateVn)}</span>
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A]">
            <span className="font-semibold text-[#475569]">Số tiền giải ngân bằng chữ: </span>
            <strong className="font-extrabold italic text-[#0F172A]">{principalInWords}.</strong>
          </div>
        </div>

        {/* Detachable Tamper-Evident Vault Seal Ticket & Optional Server-Configured VietQR */}
        <div className="print-no-break mt-3.5 rounded-xl border-2 border-dashed border-[#0F3D91] bg-[#F8FAFC] p-3.5 print:mt-2.5 print:p-2.5">
          <div className="flex flex-col gap-3.5 xl:flex-row xl:items-center xl:justify-between print:flex-row print:items-center print:justify-between">
            {/* Left: Real Scannable Vault Seal QR */}
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white p-1">
                <svg
                  viewBox={`0 0 ${sealQrSvg.viewBoxSize} ${sealQrSvg.viewBoxSize}`}
                  shapeRendering="crispEdges"
                  aria-label={`Mã QR niêm phong ${contract.sealBarcode}`}
                  className="h-full w-full"
                >
                  <rect width="100%" height="100%" fill="#FFFFFF" />
                  <path d={sealQrSvg.pathData} fill="#0F172A" />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-extrabold text-[#0F172A]">
                    Tem vỡ niêm phong QR
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-extrabold text-[#0F3D91] tabular-nums whitespace-nowrap">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    {contract.sealBarcode}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#334155] tabular-nums">
                  Ngăn két:{' '}
                  <strong className="whitespace-nowrap">{contract.vaultBayCode}</strong> (
                  {custodyBadge.label}) • HĐ: <strong>{statusBadge.label}</strong>
                </p>
                <p className="mt-0.5 text-sm text-[#334155] tabular-nums">
                  Cam kết bảo quản (150% gốc):{' '}
                  <strong className="text-emerald-800 whitespace-nowrap">
                    {formatVnd(insuranceCoverage)}
                  </strong>
                </p>
              </div>
            </div>

            {/* Right: Server-Configured Static VietQR (>= 25mm / h-24 w-24) — Hidden completely when null */}
            {activeVietQr && vietQrSvg && (
              <div className="flex items-center gap-3 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 shrink-0 tabular-nums max-w-md">
                <div className="h-24 w-24 shrink-0 rounded border border-[#E2E8F0] bg-white p-1">
                  <svg
                    viewBox={`0 0 ${vietQrSvg.viewBoxSize} ${vietQrSvg.viewBoxSize}`}
                    shapeRendering="crispEdges"
                    aria-label={`Mã VietQR thanh toán hợp đồng ${contract.contractCode}`}
                    className="h-full w-full"
                  >
                    <rect width="100%" height="100%" fill="#FFFFFF" />
                    <path d={vietQrSvg.pathData} fill="#0F172A" />
                  </svg>
                </div>
                <div className="min-w-0 text-left text-sm space-y-0.5">
                  <p className="font-extrabold text-[#0F3D91]">
                    VietQR Napas 247 (BIN {activeVietQr.bankBin})
                  </p>
                  <p className="text-[#0F172A]">
                    STK: <strong className="whitespace-nowrap">{activeVietQr.accountNo}</strong> •{' '}
                    <span className="font-semibold">{activeVietQr.accountName}</span>
                  </p>
                  <p className="text-[#334155]">
                    Nội dung CK:{' '}
                    <code className="rounded bg-[#EEF4FF] px-1.5 py-0.5 font-extrabold text-[#0F3D91] whitespace-nowrap">
                      {activeVietQr.transferMemo}
                    </code>
                  </p>
                  <p className="text-sm text-[#475569] leading-snug">
                    Quét mã chuyển khoản theo nội dung định danh (nhập số tiền theo thông báo kỳ
                    hạn)
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Equal-Baseline 3-Column Signatures — Blank Verification Lines Unless Explicitly Verified */}
        <div className="print-no-break mt-4 grid grid-cols-1 gap-5 sm:grid-cols-3 print:mt-3.5 print:grid-cols-3 text-center text-sm">
          <div className="flex flex-col justify-between min-h-[124px] print:min-h-[104px]">
            <div>
              <p className="font-extrabold text-[#0F172A]">Khách hàng cầm cố</p>
              <p className="mt-0.5 text-sm text-[#475569]">
                (Ký, ghi rõ họ tên &amp; xác nhận tem niêm phong)
              </p>
            </div>
            <div className="mt-auto pt-8 print:pt-6">
              <p className="text-[#64748B]">....................................</p>
              <p className="mt-0.5 font-bold text-[#0F172A]">{contract.customerName}</p>
            </div>
          </div>

          <div className="flex flex-col justify-between min-h-[124px] print:min-h-[104px]">
            <div>
              <p className="font-extrabold text-[#0F172A]">Thủ kho / Thẩm định viên</p>
              <p className="mt-0.5 text-sm text-[#475569]">
                (Kiểm định &amp; nhập két{' '}
                <span className="whitespace-nowrap font-semibold text-[#0F172A]">
                  {contract.vaultBayCode}
                </span>
                )
              </p>
            </div>
            <div className="mt-auto pt-8 print:pt-6">
              <p className="text-[#64748B]">....................................</p>
              <p className="mt-0.5 font-bold text-[#0F172A]">
                {verifiedAssetSerial
                  ? 'Đã kiểm định Serial & ODO thực tế'
                  : 'Họ tên: ................................'}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between min-h-[124px] print:min-h-[104px]">
            <div>
              <p className="font-extrabold text-[#0F172A]">Giao dịch viên lập HĐ</p>
              <p className="mt-0.5 text-sm text-[#475569]">(Giải ngân &amp; ghi sổ ANTT ĐK13)</p>
            </div>
            <div className="mt-auto pt-8 print:pt-6">
              <p className="text-[#64748B]">....................................</p>
              <p className="mt-0.5 font-bold text-[#0F172A]">{operatorName}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
