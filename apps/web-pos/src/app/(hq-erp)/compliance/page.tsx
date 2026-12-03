'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BRAND_446,
  ContractStatus,
  type AnttDk13RowDto,
  type PawnContractDetailDto,
} from '@webcamdo/contracts';
import { VndMoney } from '@webcamdo/financial-engine';
import { formatVnd } from '@webcamdo/ui';
import { getContractStatusBadge } from '@webcamdo/ui/pos';
import { canRoleAccessPosPath } from '@/lib/pos-auth-cookie';
import { fetchPosAnttDk13, fetchPosContracts } from '@/lib/pos-api';
import { formatDateVn } from '@/lib/pos-constants';
import { PosStatusBadge } from '@/components/pos-badge';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertTriangle,
  BookOpenCheck,
  Download,
  LockKeyhole,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';

const DEFAULT_MONTHLY_INTEREST_LABEL = '1,5%/tháng';
const ALL_CONTRACT_STATUSES: readonly ContractStatus[] = Object.values(ContractStatus);

const VN_ISO_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const VN_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
});

function formatMonthlyStatutoryRateVi(annualStatutoryInterestBps: number | undefined): string {
  if (
    typeof annualStatutoryInterestBps !== 'number' ||
    !Number.isFinite(annualStatutoryInterestBps) ||
    annualStatutoryInterestBps <= 0
  ) {
    return DEFAULT_MONTHLY_INTEREST_LABEL;
  }
  const monthlyPct = annualStatutoryInterestBps / 1200;
  const formatted = monthlyPct
    .toFixed(2)
    .replace(/\.00$/, '')
    .replace(/(\.\d)0$/, '$1')
    .replace('.', ',');
  return `${formatted}%/tháng`;
}

export default function ComplianceAnttDk13Page() {
  const {
    branches,
    selectedBranchId,
    activeCounterBranch,
    activeOperator,
    isApiLive,
    reportApiHealth,
  } = usePosSession();

  const canAccessCompliance = Boolean(
    activeOperator && canRoleAccessPosPath(activeOperator.role, '/compliance'),
  );

  const [rows, setRows] = useState<readonly AnttDk13RowDto[]>([]);
  const [contracts, setContracts] = useState<readonly PawnContractDetailDto[]>([]);
  const [loadedBranchId, setLoadedBranchId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Request sequence + AbortController preventing stale branch data from appearing or printing under a new branch header
  const loadSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  const loadAnttBook = useCallback(
    async (options?: { readonly silent?: boolean }) => {
      if (!canAccessCompliance) {
        setRows([]);
        setContracts([]);
        setLoadedBranchId(null);
        setForbiddenMessage(
          'Vai trò hiện tại không có thẩm quyền truy cập Sổ Quản Lý ANTT Mẫu ĐK13.',
        );
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      activeAbortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const targetBranch = selectedBranchId;

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
        setLoadedBranchId(null);
      }

      try {
        const [anttRes, contractsRes] = await Promise.all([
          fetchPosAnttDk13(targetBranch, controller.signal),
          fetchPosContracts({ branchId: targetBranch }, controller.signal),
        ]);

        if (
          controller.signal.aborted ||
          seq !== loadSeqRef.current ||
          anttRes.aborted ||
          contractsRes.aborted
        ) {
          return;
        }

        if (anttRes.statusCode === 401 || contractsRes.statusCode === 401) {
          return;
        }

        reportApiHealth(anttRes.isLiveApi);

        if (anttRes.statusCode === 403) {
          setRows([]);
          setContracts([]);
          setLoadedBranchId(null);
          setForbiddenMessage(
            anttRes.errorMessage ??
              'Không đủ thẩm quyền truy cập Sổ Quản Lý ANTT Mẫu ĐK13.',
          );
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        setForbiddenMessage(null);
        setRows(anttRes.isLiveApi ? anttRes.data : []);
        setContracts(contractsRes.isLiveApi ? contractsRes.data : []);
        setLoadedBranchId(anttRes.isLiveApi ? targetBranch : null);
        setIsLoading(false);
        setIsRefreshing(false);
      } finally {
        if (activeAbortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [selectedBranchId, canAccessCompliance, reportApiHealth],
  );

  useEffect(() => {
    void loadAnttBook({ silent: false });
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadAnttBook]);

  // H3 Fix: Map each contractCode to its policy monthly statutory interest rate (fallback `1,5%/tháng`)
  const monthlyRateByContract = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contracts) {
      map.set(
        c.contractCode,
        formatMonthlyStatutoryRateVi(c.policySnapshot?.annualStatutoryInterestBps),
      );
    }
    return map;
  }, [contracts]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.contractCode.toLowerCase().includes(q) ||
        row.customerFullName.toLowerCase().includes(q) ||
        row.cccdMasked.toLowerCase().includes(q) ||
        row.collateralSummary.toLowerCase().includes(q) ||
        row.sealBarcode.toLowerCase().includes(q)
      );
    });
  }, [rows, searchQuery, statusFilter]);

  const totalPrincipalVnd = useMemo(() => {
    let sum = VndMoney.ZERO;
    for (const r of filteredRows) {
      try {
        sum = sum.add(VndMoney.of(r.principalVnd));
      } catch {
        // Ignore malformed string
      }
    }
    return sum;
  }, [filteredRows]);

  const selectedBranchDisplay = useMemo(() => {
    if (selectedBranchId === 'ALL') {
      return {
        title: `Sổ Tổng Hợp — ${BRAND_446.brandName} (446 Bà Hạt)`,
        address: BRAND_446.headquartersAddress,
      };
    }
    const found = branches.find((b) => b.id === selectedBranchId) ?? activeCounterBranch;
    return {
      title: found.name,
      address: found.address,
    };
  }, [selectedBranchId, branches, activeCounterBranch]);

  const isBranchDataSynced = loadedBranchId === selectedBranchId && !isLoading;
  const isFilteredSubset = statusFilter !== 'ALL' || searchQuery.trim().length > 0;

  const filterSummaryText = useMemo(() => {
    if (!isFilteredSubset) return null;
    const parts: string[] = [];
    if (statusFilter !== 'ALL') {
      parts.push(`trạng thái "${getContractStatusBadge(statusFilter as ContractStatus).label}"`);
    }
    if (searchQuery.trim().length > 0) {
      parts.push(`từ khóa "${searchQuery.trim()}"`);
    }
    return `Trích lục theo bộ lọc: ${parts.join(' và ')} (hiển thị ${filteredRows.length}/${rows.length} hợp đồng).`;
  }, [isFilteredSubset, statusFilter, searchQuery, filteredRows.length, rows.length]);

  const escapeCsvCell = (raw: string | number): string => {
    const cleaned = String(raw)
      .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' ')
      .trim();
    const formulaSafe = /^[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  };

  // Keep CSV header strictly on row 1; append filter summary comment AFTER data rows!
  const handleExportCsv = () => {
    if (!isApiLive || forbiddenMessage || !isBranchDataSynced) return;
    const header = [
      'STT',
      'So_Hop_Dong',
      'Ngay_Lap',
      'Ho_Va_Ten_Khach_Hang',
      'So_CCCD_Dinh_Danh',
      'Dia_Chi_Thuong_Tru',
      'Tai_San_Cam_Co_Serial',
      'Ma_Tem_Niem_Phong',
      'So_Tien_Cam_VND',
      'Lai_Suat_Thang',
      'Trang_Thai',
    ];
    const csvLines = [
      header.map(escapeCsvCell).join(','),
      ...filteredRows.map((r) => {
        const statusLabel = getContractStatusBadge(r.status).label;
        const rateLabel =
          monthlyRateByContract.get(r.contractCode) ?? DEFAULT_MONTHLY_INTEREST_LABEL;
        return [
          escapeCsvCell(r.stt),
          escapeCsvCell(r.contractCode),
          escapeCsvCell(formatDateVn(r.dateVn)),
          escapeCsvCell(r.customerFullName),
          escapeCsvCell(r.cccdMasked),
          escapeCsvCell(r.address),
          escapeCsvCell(r.collateralSummary),
          escapeCsvCell(r.sealBarcode),
          escapeCsvCell(r.principalVnd),
          escapeCsvCell(rateLabel),
          escapeCsvCell(statusLabel),
        ].join(',');
      }),
      ...(filterSummaryText ? [escapeCsvCell(`# ${filterSummaryText}`)] : []),
    ];
    const blob = new Blob([`\uFEFF${csvLines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `So-ANTT-DK13-CamDo446-${VN_ISO_DATE_FMT.format(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportAndPrintDisabled =
    !isApiLive || Boolean(forbiddenMessage) || !isBranchDataSynced;
  const currentVnYear = VN_YEAR_FMT.format(new Date());

  return (
    <div className="space-y-5">
      {/* Screen Toolbar (Hidden when printing) */}
      <div className="bank-card no-print flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <BookOpenCheck className="h-6 w-6 shrink-0 text-[#0F3D91]" />
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
              Sổ Quản Lý Kinh Doanh Dịch Vụ Cầm Đồ — Mẫu ĐK13 (Nghị Định 96/2016/NĐ-CP)
            </h1>
          </div>
          <p className="mt-1 text-[15px] text-[#475569]">
            Tự động kết chuyển theo thời gian thực khi PGD phát hành hoặc tất toán hợp đồng • Bố cục
            chuẩn khổ A4 đủ cột Lãi suất &amp; Chữ ký khách hàng xuất trình đoàn kiểm tra Cảnh sát
            QLHC về TTXH.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Sentence case Vietnamese */}
          {!isApiLive && (
            <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-extrabold text-[#991B1B] whitespace-nowrap">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Mất kết nối API — Đã khóa xuất/in
            </span>
          )}
          <button
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={() => void loadAnttBook({ silent: true })}
            className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${
                isLoading || isRefreshing ? 'animate-spin text-[#0F3D91]' : ''
              }`}
            />
            Đồng bộ Sổ ĐK13
          </button>

          <button
            type="button"
            disabled={exportAndPrintDisabled}
            title={
              !isApiLive
                ? 'Không được xuất CSV khi mất kết nối API'
                : forbiddenMessage
                  ? 'Không đủ thẩm quyền xuất sổ ĐK13'
                  : undefined
            }
            onClick={handleExportCsv}
            className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-50"
          >
            <Download className="h-4 w-4 shrink-0" />
            Xuất file CSV
          </button>

          <button
            type="button"
            disabled={exportAndPrintDisabled}
            title={
              !isApiLive
                ? 'Không được in Sổ ĐK13 khi mất kết nối API'
                : forbiddenMessage
                  ? 'Không đủ thẩm quyền in sổ ĐK13'
                  : undefined
            }
            onClick={() => window.print()}
            className="bank-btn bank-btn-primary bank-focus px-4 text-sm disabled:opacity-50"
          >
            <Printer className="h-4 w-4 shrink-0" />
            In Sổ Mẫu ĐK13 (A4)
          </button>
        </div>
      </div>

      {/* Explicit 403 Alert */}
      {forbiddenMessage && (
        <div
          role="alert"
          className="no-print rounded-2xl border border-red-300 bg-red-50 p-5 text-[#991B1B] space-y-1.5"
        >
          <div className="flex items-center gap-2.5">
            <LockKeyhole className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-extrabold">
              Không đủ thẩm quyền truy cập Sổ Quản Lý ANTT Mẫu ĐK13
            </h2>
          </div>
          <p className="text-sm font-medium text-[#7F1D1D]">{forbiddenMessage}</p>
        </div>
      )}

      {/* Filter Bar (Hidden when printing) — L5 `text-[15px]` & L10 Full Enum Options */}
      {!forbiddenMessage && (
        <div className="bank-card no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-3 text-sm sm:w-auto">
            <label
              htmlFor="dk13-status-filter"
              className="font-bold text-[#0F172A] whitespace-nowrap"
            >
              Trạng thái HĐ:
            </label>
            <select
              id="dk13-status-filter"
              aria-label="Lọc trạng thái hợp đồng trên sổ ĐK13"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="pos-input min-h-[44px] w-full max-w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white pl-3.5 pr-10 py-2 text-[15px] font-semibold text-[#0F172A] sm:w-auto"
            >
              <option value="ALL">Tất cả trạng thái ({rows.length} dòng)</option>
              {ALL_CONTRACT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {getContractStatusBadge(st).label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-80 xl:w-96">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              maxLength={120}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên KH, CCCD, mã HĐ..."
              aria-label="Tìm kiếm trong sổ ĐK13"
              className="pos-input min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-[15px] text-[#0F172A]"
            />
          </div>
        </div>
      )}

      {/* Official Printable Statutory Book Surface (H3: >= 10.5pt print font, Interest Rate & Customer Signature columns) */}
      {!forbiddenMessage && (
        <section className="print-surface rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-6 shadow-xs text-[#0F172A]">
          {/* Statutory Top Header */}
          <div className="grid grid-cols-1 gap-4 border-b-2 border-[#0F172A] pb-4 md:grid-cols-2 print:grid-cols-2 print:pb-3">
            <div className="min-w-0 space-y-1 text-sm break-words">
              <p className="font-extrabold text-[#0F3D91]">{BRAND_446.legalEntity}</p>
              <p className="font-bold text-[#0F172A]">
                Cơ sở kinh doanh: {selectedBranchDisplay.title}
              </p>
              <p className="text-[#334155]">Địa điểm kinh doanh: {selectedBranchDisplay.address}</p>
              <p className="text-[#334155] tabular-nums">
                Điện thoại trực ban:{' '}
                <strong className="text-[#0F172A] whitespace-nowrap">
                  {BRAND_446.hotlinePrimary}
                </strong>
              </p>
            </div>

            <div className="min-w-0 space-y-1 text-left text-sm md:text-right print:text-right break-words">
              <p className="font-extrabold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
              <p className="font-semibold underline underline-offset-4">
                Độc lập - Tự do - Hạnh phúc
              </p>
              <p className="pt-1 text-sm font-bold text-[#0F172A]">
                Mẫu số: ĐK13 (NĐ 96/2016/NĐ-CP &amp; NĐ 56/2023/NĐ-CP)
              </p>
            </div>
          </div>

          {/* Book Title */}
          <div className="my-4 text-center print:my-3">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A] print:text-lg">
              Sổ Quản Lý Kinh Doanh Dịch Vụ Cầm Đồ
            </h2>
            <p className="mt-1 text-sm text-[#475569] tabular-nums">
              Tổng số lượt ghi sổ kết xuất:{' '}
              <strong className="text-[#0F172A] whitespace-nowrap">
                {isApiLive && isBranchDataSynced ? `${filteredRows.length} hợp đồng` : '—'}
              </strong>{' '}
              • Tổng giá trị tiền cầm cố ghi nhận:{' '}
              <strong className="text-[#0F3D91] whitespace-nowrap">
                {isApiLive && isBranchDataSynced ? formatVnd(totalPrincipalVnd) : '—'}
              </strong>
            </p>
          </div>

          {/* Explicit Filter Notice inside Printable Surface (Sentence Case) */}
          {filterSummaryText && (
            <div className="mb-3 rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-2 text-sm font-bold text-amber-950">
              Lưu ý trích lục: {filterSummaryText} Để in đầy đủ toàn bộ Sổ ĐK13 của cơ sở, vui lòng
              chọn &ldquo;Tất cả trạng thái&rdquo; và xóa ô tìm kiếm.
            </div>
          )}

          {/* Mobile, Tablet & Small-Laptop ĐK13 Cards (<1280px, hidden on A4 print) */}
          <div className="xl:hidden print:hidden divide-y divide-[#E2E8F0] border border-[#CBD5E1] bg-white tabular-nums">
            {!isBranchDataSynced ? (
              <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
                Đang kết xuất dữ liệu Sổ Quản Lý ANTT Mẫu ĐK13...
              </div>
            ) : !isApiLive ? (
              <div className="px-4 py-10 text-center text-[15px] font-bold text-[#991B1B]">
                Mất kết nối tới Core API. Đã ẩn dữ liệu mẫu để đảm bảo tính xác thực pháp lý của Sổ
                ANTT ĐK13.
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
                Không có bản ghi nào khớp điều kiện tra cứu.
              </div>
            ) : (
              filteredRows.map((row) => {
                const statusBadge = getContractStatusBadge(row.status);
                const rateLabel =
                  monthlyRateByContract.get(row.contractCode) ?? DEFAULT_MONTHLY_INTEREST_LABEL;
                return (
                  <article
                    key={`card-${row.contractCode}-${row.stt}`}
                    className="p-4 space-y-2.5 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-md bg-[#EEF4FF] px-1.5 text-sm font-bold text-[#0F3D91]">
                          #{row.stt}
                        </span>
                        <span className="text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                          {row.contractCode}
                        </span>
                        <span className="text-sm text-[#475569] whitespace-nowrap">
                          • {formatDateVn(row.dateVn)}
                        </span>
                      </div>
                      <PosStatusBadge badge={statusBadge} />
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="min-w-0">
                        <p className="text-[15px] font-bold text-[#0F172A]">
                          {row.customerFullName}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#475569]">
                          CCCD: {row.cccdMasked}
                        </p>
                        <p className="mt-0.5 text-sm text-[#334155] leading-snug">
                          {row.address}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#0F172A] leading-snug">
                          {row.collateralSummary}
                        </p>
                        <p className="mt-1 text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                          Tem: {row.sealBarcode} • Lãi: {rateLabel}
                        </p>
                        <p className="mt-1 text-base font-extrabold text-[#0F172A] whitespace-nowrap">
                          Số tiền cầm: {formatVnd(row.principalVnd)}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Official Register Table (9 Balanced Fixed-% Columns including Interest Rate & Customer Signature — Zero Clipping on 1280px & A4 Print) */}
          <div className="hidden xl:block print:block overflow-x-auto print:overflow-visible">
            <table className="dk13-print-table w-full table-fixed border-collapse border border-[#CBD5E1] text-left text-sm">
              <colgroup>
                <col style={{ width: '5.5%' }} />
                <col style={{ width: '11.5%' }} />
                <col style={{ width: '14.5%' }} />
                <col style={{ width: '14.5%' }} />
                <col style={{ width: '16.5%' }} />
                <col style={{ width: '13.5%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
              </colgroup>
              <thead>
                <tr className="bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                  <th className="border border-[#CBD5E1] px-1 py-2.5 text-center">STT</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5">Số HĐ &amp; Ngày</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5">Người cầm &amp; CCCD</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5">Địa chỉ cư trú</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5">Tài sản &amp; Mã tem</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5 text-right">Số tiền cầm</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5 text-center">Lãi suất</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5">Tình trạng</th>
                  <th className="border border-[#CBD5E1] px-2 py-2.5 text-center">Chữ ký KH</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {!isBranchDataSynced ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-[#CBD5E1] px-4 py-10 text-center text-[15px] text-[#475569]"
                    >
                      Đang kết xuất dữ liệu Sổ Quản Lý ANTT Mẫu ĐK13...
                    </td>
                  </tr>
                ) : !isApiLive ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-[#CBD5E1] px-4 py-10 text-center text-[15px] font-bold text-[#991B1B]"
                    >
                      Mất kết nối tới Core API. Đã ẩn dữ liệu mẫu để đảm bảo tính xác thực pháp lý
                      của Sổ ANTT ĐK13.
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-[#CBD5E1] px-4 py-10 text-center text-[15px] text-[#475569]"
                    >
                      Không có bản ghi nào khớp điều kiện tra cứu.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const statusBadge = getContractStatusBadge(row.status);
                    const rateLabel =
                      monthlyRateByContract.get(row.contractCode) ?? DEFAULT_MONTHLY_INTEREST_LABEL;
                    return (
                      <tr key={`${row.contractCode}-${row.stt}`} className="bank-row-hover">
                        <td className="border border-[#E2E8F0] px-1.5 py-2.5 text-center align-top font-bold text-[#334155]">
                          {row.stt}
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top break-words">
                          <p className="font-bold text-[#0F3D91]">{row.contractCode}</p>
                          <p className="mt-0.5 text-sm text-[#475569]">
                            {formatDateVn(row.dateVn)}
                          </p>
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top break-words">
                          <p className="font-bold text-[#0F172A] leading-snug">
                            {row.customerFullName}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-[#475569]">
                            {row.cccdMasked}
                          </p>
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top text-[#334155] leading-snug break-words">
                          {row.address}
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top break-words">
                          <p className="font-medium text-[#0F172A] leading-snug">
                            {row.collateralSummary}
                          </p>
                          <p className="mt-1 text-sm font-bold text-[#0F3D91]">
                            Tem: {row.sealBarcode}
                          </p>
                        </td>
                        <td className="dk13-vnd-cell border border-[#E2E8F0] px-1.5 py-2.5 align-top text-right font-extrabold text-[#0F172A]">
                          {formatVnd(row.principalVnd)}
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top text-center font-bold text-[#0F172A] break-words">
                          {rateLabel}
                        </td>
                        <td className="border border-[#E2E8F0] px-2 py-2.5 align-top break-words">
                          <span className="print:hidden">
                            <PosStatusBadge badge={statusBadge} className="px-2 py-0.5" />
                          </span>
                          <span className="hidden print:inline font-bold text-[#0F172A]">
                            {statusBadge.label}
                          </span>
                        </td>
                        <td className="border border-[#E2E8F0] px-1.5 py-2.5 align-bottom text-center text-[#64748B] break-words">
                          <span className="block pt-4 text-sm">............</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Responsive Statutory Ledger Summary Strip */}
          <div className="print-no-break flex flex-wrap items-center justify-between gap-2 border border-t-0 border-[#CBD5E1] bg-[#EEF4FF] px-4 py-3 text-sm font-bold text-[#0F172A] tabular-nums">
            <span>Tổng cộng số tiền cầm cố ghi nhận trên bảng kết xuất:</span>
            <span className="text-base font-extrabold text-[#0F3D91] whitespace-nowrap">
              {isApiLive && isBranchDataSynced ? formatVnd(totalPrincipalVnd) : '—'}
            </span>
          </div>

          {/* Official Police Inspection & Representative Signatures */}
          <div className="print-no-break mt-6 grid grid-cols-1 gap-6 text-center text-sm md:grid-cols-3 print:mt-5 print:grid-cols-3">
            <div className="flex min-h-[140px] flex-col justify-between print:min-h-[115px]">
              <div>
                <p className="font-extrabold text-[#0F172A]">Người trực tiếp ghi sổ</p>
                <p className="mt-0.5 text-sm text-[#475569]">(Ký, ghi rõ họ tên)</p>
              </div>
              <p className="mt-auto pt-10 font-bold text-[#0F172A] print:pt-8">
                {activeOperator
                  ? `${activeOperator.fullName} (${activeOperator.staffCode})`
                  : '........................................'}
              </p>
            </div>
            <div className="flex min-h-[140px] flex-col justify-between print:min-h-[115px]">
              <div>
                <p className="font-extrabold text-[#0F172A]">Người đứng đầu cơ sở kinh doanh</p>
                <p className="mt-0.5 text-sm text-[#475569]">
                  (Ký, đóng dấu xác nhận {BRAND_446.brandName})
                </p>
              </div>
              <p className="mt-auto pt-10 font-semibold text-[#475569] print:pt-8">
                ........................................
              </p>
            </div>
            <div className="flex min-h-[140px] flex-col justify-between print:min-h-[115px]">
              <div>
                <p className="font-extrabold text-[#0F172A]">
                  Xác nhận kiểm tra của Cơ quan Công an
                </p>
                <p className="mt-0.5 text-sm text-[#475569]">
                  (Cán bộ Cảnh sát QLHC về TTXH ký ghi nhận)
                </p>
              </div>
              <p className="mt-auto pt-10 font-semibold text-[#475569] tabular-nums print:pt-8">
                Ngày ...... tháng ...... năm {currentVnYear}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
