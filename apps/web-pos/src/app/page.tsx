'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BRAND_446,
  LeadStatus,
  StaffRole,
  type LeadRecordDto,
  type PawnContractDetailDto,
  type PosDashboardSummaryDto,
} from '@webcamdo/contracts';
import type { VnLocalDate } from '@webcamdo/financial-engine';
import { formatVnd, formatVndShort } from '@webcamdo/ui';
import { getLeadStatusBadge, isInTermContractStatus } from '@webcamdo/ui/pos';
import {
  type PosApiResult,
  claimOnlineLead,
  CUSTOMER_PORTAL_URL,
  fetchPosContracts,
  fetchPosDashboard,
  fetchPosLeads,
  resolveCustomerPortalUrl,
} from '@/lib/pos-api';
import { getAssetCategoryLabel, normalizeToVnIsoDate } from '@/lib/pos-constants';
import {
  AppraisalModeBadge,
  computeRemainingLeadSlaMs,
  PosStatusBadge,
  SlaCountdownTimer,
} from '@/components/pos-badge';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  LockKeyhole,
  PhoneCall,
  RefreshCw,
  Search,
  UserPlus,
} from 'lucide-react';

type LeadFilterTab = 'ALL' | 'NEW' | 'CLAIMED' | 'CONVERTED';

const CONTRACTS_DUE_SOON_POLL_MS = 30_000;

const LEAD_ORIGINATION_ROLES: readonly StaffRole[] = [
  StaffRole.TELLER,
  StaffRole.APPRAISER,
  StaffRole.BRANCH_MANAGER,
  StaffRole.SUPER_ADMIN,
];

function formatShortBranchName(branchName: string): string {
  return branchName.split(/\s*[—–-]\s*/)[0]?.trim() || branchName;
}

function formatMaskedLeadPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) {
    return '***';
  }
  return `${digits.slice(0, 4)} *** ${digits.slice(-3)}`;
}

const VN_TIME_FMT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
});

const VN_DATE_FMT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const VN_TODAY_ISO_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function formatLeadTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${VN_TIME_FMT.format(date)} • ${VN_DATE_FMT.format(date)}`;
}

function toSlaDeadlineMs(slaDeadlineIso: string | undefined): number {
  if (!slaDeadlineIso) return Number.POSITIVE_INFINITY;
  const ts = new Date(slaDeadlineIso).getTime();
  return Number.isNaN(ts) ? Number.POSITIVE_INFINITY : ts;
}

function getVnTodayPlusDaysIso(days: number): VnLocalDate {
  const [y, m, d] = VN_TODAY_ISO_FMT.format(new Date()).split('-').map(Number);
  const shifted = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) + days * 86_400_000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
    shifted.getUTCDate(),
  ).padStart(2, '0')}` as VnLocalDate;
}

type SlaRowTone = 'urgent' | 'warning' | 'none';

// Use exact same `computeRemainingLeadSlaMs` as SlaCountdownTimer so row colour & badge always match
function getSlaRowTone(lead: LeadRecordDto, nowTs: number): SlaRowTone {
  if (lead.status !== LeadStatus.NEW || nowTs <= 0) return 'none';
  const remainingMs = computeRemainingLeadSlaMs(lead.slaDeadlineIso, lead.createdAtIso, nowTs);
  if (remainingMs < 60_000) return 'urgent';
  if (remainingMs < 180_000) return 'warning';
  return 'none';
}

function PosCounterDashboardWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forbiddenRedirect = searchParams.get('forbidden') === '1';
  const { selectedBranchId, activeOperator, isApiLive, reportApiHealth } = usePosSession();

  const canOriginateAndClaimLeads = Boolean(
    activeOperator && LEAD_ORIGINATION_ROLES.includes(activeOperator.role),
  );

  const [dashboard, setDashboard] = useState<PosDashboardSummaryDto | null>(null);
  const [leads, setLeads] = useState<readonly LeadRecordDto[]>([]);
  const [contracts, setContracts] = useState<readonly PawnContractDetailDto[]>([]);
  const [revealedPhoneIds, setRevealedPhoneIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [portalUrl, setPortalUrl] = useState<string>(CUSTOMER_PORTAL_URL);
  const [forbiddenDismissed, setForbiddenDismissed] = useState<boolean>(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [nowTs, setNowTs] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [lastSyncedTime, setLastSyncedTime] = useState<string>('');
  const [filterTab, setFilterTab] = useState<LeadFilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [claimingLeadId, setClaimingLeadId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    readonly tone: 'success' | 'error';
    readonly message: string;
  } | null>(null);

  // Request sequencing, single-flight guard, mutation epoch & 30s contracts throttle
  const loadSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const pollInFlightRef = useRef<boolean>(false);
  const lastMutationEpochRef = useRef<number>(0);
  const lastContractsFetchedAtRef = useRef<number>(0);
  const lastContractsBranchRef = useRef<string>('');

  useEffect(() => {
    setPortalUrl(resolveCustomerPortalUrl());
  }, []);

  useEffect(() => {
    if (forbiddenRedirect) {
      setForbiddenDismissed(false);
    }
  }, [forbiddenRedirect]);

  const toggleRevealPhone = useCallback((leadId: string) => {
    setRevealedPhoneIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) {
        next.delete(leadId);
      } else {
        next.add(leadId);
      }
      return next;
    });
  }, []);

  const loadDashboardAndQueue = useCallback(
    async (silent = false) => {
      if (silent) {
        if (
          pollInFlightRef.current ||
          (typeof document !== 'undefined' && document.visibilityState === 'hidden')
        ) {
          return;
        }
      } else {
        activeAbortRef.current?.abort();
        setIsRefreshing(true);
      }

      const seq = ++loadSeqRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;
      pollInFlightRef.current = true;
      const targetBranch = selectedBranchId;
      const mutationEpochAtStart = lastMutationEpochRef.current;

      const shouldFetchContracts =
        !silent ||
        lastContractsBranchRef.current !== targetBranch ||
        Date.now() - lastContractsFetchedAtRef.current >= CONTRACTS_DUE_SOON_POLL_MS;

      try {
        const [dashRes, leadsRes, contractsRes] = await Promise.all([
          fetchPosDashboard(targetBranch, controller.signal),
          canOriginateAndClaimLeads
            ? fetchPosLeads({ branchId: targetBranch }, controller.signal)
            : Promise.resolve<PosApiResult<readonly LeadRecordDto[]>>({
                data: [],
                isLiveApi: true,
                statusCode: 403,
                fetchedAtIso: new Date().toISOString(),
                errorMessage:
                  'Hàng đợi tiếp nhận phiếu thẩm định chỉ dành cho Giao dịch viên, Thẩm định viên và Cửa hàng trưởng.',
              }),
          shouldFetchContracts
            ? fetchPosContracts({ branchId: targetBranch }, controller.signal)
            : Promise.resolve(null),
        ]);

        if (
          controller.signal.aborted ||
          seq !== loadSeqRef.current ||
          dashRes.aborted ||
          leadsRes.aborted ||
          contractsRes?.aborted
        ) {
          return;
        }

        if (
          dashRes.statusCode === 401 ||
          leadsRes.statusCode === 401 ||
          contractsRes?.statusCode === 401
        ) {
          return;
        }

        setDashboard(dashRes.isLiveApi ? dashRes.data : null);

        // Ignore silent poll lead overwrites if a claim mutation occurred while the poll was in flight
        if (!silent || lastMutationEpochRef.current === mutationEpochAtStart) {
          setLeads(leadsRes.isLiveApi ? leadsRes.data : []);
        }

        if (contractsRes !== null) {
          setContracts(contractsRes.isLiveApi ? contractsRes.data : []);
          if (contractsRes.isLiveApi) {
            lastContractsFetchedAtRef.current = Date.now();
            lastContractsBranchRef.current = targetBranch;
          }
        }

        const live =
          dashRes.isLiveApi &&
          leadsRes.isLiveApi &&
          (contractsRes === null || contractsRes.isLiveApi);
        reportApiHealth(live);

        if (
          dashRes.statusCode === 403 ||
          leadsRes.statusCode === 403 ||
          contractsRes?.statusCode === 403
        ) {
          setPermissionNotice(
            dashRes.statusCode === 403
              ? (dashRes.errorMessage ?? 'Tài khoản hiện tại không đủ thẩm quyền xem chỉ số PGD này.')
              : leadsRes.statusCode === 403
                ? 'Tài khoản hiện tại có quyền xem chỉ số vận hành; chức năng tiếp nhận Lead & lập hợp đồng dành cho Giao dịch viên, Thẩm định viên và Cửa hàng trưởng.'
                : (contractsRes?.errorMessage ?? 'Không đủ thẩm quyền truy cập danh sách hợp đồng.'),
          );
        } else {
          setPermissionNotice(null);
        }

        if (live) {
          setLastSyncedTime(
            new Intl.DateTimeFormat('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }).format(new Date()),
          );
        }
        setIsLoading(false);
        setIsRefreshing(false);
      } finally {
        if (activeAbortRef.current === controller) {
          pollInFlightRef.current = false;
        }
      }
    },
    [selectedBranchId, canOriginateAndClaimLeads, reportApiHealth],
  );

  // Clear loading state cleanly on branch switch & abort stale branch requests on unmount
  useEffect(() => {
    setIsLoading(true);
    void loadDashboardAndQueue(false);
    return () => {
      activeAbortRef.current?.abort();
      pollInFlightRef.current = false;
    };
  }, [loadDashboardAndQueue]);

  // Single-flight 6s polling paused while hidden, resuming on tab visibility
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      void loadDashboardAndQueue(true);
    }, 6000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadDashboardAndQueue(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [autoRefresh, loadDashboardAndQueue]);

  useEffect(() => {
    setNowTs(Date.now());
    const ticker = setInterval(() => {
      setNowTs(Date.now());
    }, 1000);
    return () => clearInterval(ticker);
  }, []);

  const handleClaimLead = async (lead: LeadRecordDto, redirectAfterClaim: boolean) => {
    if (!isApiLive || !canOriginateAndClaimLeads || !activeOperator) {
      return;
    }
    lastMutationEpochRef.current += 1;
    setClaimingLeadId(lead.id);
    setFeedbackBanner(null);
    try {
      const updated = await claimOnlineLead(lead.id, {
        staffName: activeOperator.fullName,
      });
      lastMutationEpochRef.current += 1;
      setLeads((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedbackBanner({
        tone: 'success',
        message: `Đã nhận xử lý phiếu ${updated.ticketCode} (${updated.customerName}) cho ${activeOperator.fullName}.`,
      });
      if (redirectAfterClaim) {
        router.push(`/quick-pawn?leadId=${encodeURIComponent(updated.id)}`);
      }
    } catch (err) {
      setFeedbackBanner({
        tone: 'error',
        message:
          err instanceof Error
            ? `Không thể nhận phiếu ${lead.ticketCode}: ${err.message}`
            : 'Lỗi kết nối khi nhận xử lý phiếu Lead.',
      });
    } finally {
      setClaimingLeadId(null);
    }
  };

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = leads.filter((lead) => {
      if (filterTab !== 'ALL' && lead.status !== filterTab) {
        return false;
      }
      if (!q) return true;
      return (
        lead.ticketCode.toLowerCase().includes(q) ||
        lead.customerName.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        lead.modelName.toLowerCase().includes(q) ||
        lead.branchName.toLowerCase().includes(q) ||
        getAssetCategoryLabel(lead.assetCategory).toLowerCase().includes(q) ||
        lead.assetCategory.toLowerCase().includes(q)
      );
    });

    return matched.slice().sort((a, b) => {
      const aDone = a.status === LeadStatus.CONVERTED ? 1 : 0;
      const bDone = b.status === LeadStatus.CONVERTED ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return toSlaDeadlineMs(a.slaDeadlineIso) - toSlaDeadlineMs(b.slaDeadlineIso);
    });
  }, [leads, filterTab, searchQuery]);

  const dueSoonContractsCount = useMemo(() => {
    const serverToday = contracts.find((c) => c.settlementQuote?.serverTodayVn)?.settlementQuote
      ?.serverTodayVn;
    const todayVn = (serverToday as VnLocalDate | undefined) ?? getVnTodayPlusDaysIso(0);
    const [y, m, d] = todayVn.split('-').map(Number);
    const cutoffDate = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) + 7 * 86_400_000);
    const dueSoonCutoffVn = `${cutoffDate.getUTCFullYear()}-${String(
      cutoffDate.getUTCMonth() + 1,
    ).padStart(2, '0')}-${String(cutoffDate.getUTCDate()).padStart(2, '0')}`;

    return contracts.filter((contract) => {
      if (!isInTermContractStatus(contract.status) || !contract.nextDueDateVn) {
        return false;
      }
      const normDue = normalizeToVnIsoDate(contract.nextDueDateVn, todayVn);
      return normDue >= todayVn && normDue <= dueSoonCutoffVn;
    }).length;
  }, [contracts]);

  const counts = useMemo(() => {
    let newCount = 0;
    let claimedCount = 0;
    let convertedCount = 0;
    for (const l of leads) {
      if (l.status === LeadStatus.NEW) newCount += 1;
      else if (l.status === LeadStatus.CLAIMED) claimedCount += 1;
      else if (l.status === LeadStatus.CONVERTED) convertedCount += 1;
    }
    return { newCount, claimedCount, convertedCount };
  }, [leads]);

  const showLiveKpis = Boolean(dashboard && isApiLive && !isLoading);
  const cashVaultTitle =
    selectedBranchId === 'ALL' ? 'Tổng tồn quỹ tiền mặt' : 'Tồn quỹ tiền mặt PGD';

  return (
    <div className="space-y-5">
      {/* Forbidden Redirect / RBAC Notice */}
      {forbiddenRedirect && !forbiddenDismissed && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#B45309]" />
            <span>
              Tài khoản hiện tại không đủ thẩm quyền truy cập phân hệ vừa yêu cầu. Hệ thống đã
              chuyển về màn hình Tổng quan Quầy PGD.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setForbiddenDismissed(true)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 text-sm font-bold underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Page Title & Sync Toolbar */}
      <div className="bank-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${
                isApiLive ? 'bg-emerald-500' : 'bg-[#991B1B]'
              }`}
            />
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
              Bàn Giao Dịch Quầy PGD &amp; Hàng Đợi Thẩm Định (SLA 3 Phút)
            </h1>
          </div>
          <p className="mt-1 text-[15px] text-[#475569]">
            Đồng bộ tức thời yêu cầu định giá từ Cổng Khách Hàng Cầm Đồ Thảo Ty • Ưu tiên gọi xác nhận trong 3
            phút &amp; giải ngân tại quầy dưới 10 phút.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`pos-btn bank-focus inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold tabular-nums whitespace-nowrap ${
              autoRefresh
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]'
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            Làm mới 6s: {autoRefresh ? 'Bật' : 'Tắt'}
          </button>

          <button
            type="button"
            onClick={() => void loadDashboardAndQueue(false)}
            disabled={isRefreshing}
            className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-bold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 tabular-nums whitespace-nowrap"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${isRefreshing ? 'animate-spin text-[#0F3D91]' : ''}`}
            />
            Làm mới {lastSyncedTime ? `(${lastSyncedTime})` : ''}
          </button>
        </div>
      </div>

      {/* 4 High-Clarity Operational KPI Cards (Fail-Closed on Offline/Loading) */}
      <section
        aria-label="Chỉ số Vận hành PGD"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4"
      >
        {/* Card 1: Pending Online Leads */}
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Phiếu Online chờ tiếp nhận</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {showLiveKpis && dashboard ? dashboard.pendingLeadsCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">phiếu</span>
              </p>
            </div>
            <div className="bank-tint-sq is-red">
              <PhoneCall className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] pt-3 text-sm text-[#47546A] tabular-nums">
            <span className="whitespace-nowrap">
              Mới tiếp nhận:{' '}
              <strong className="text-[#991B1B]">{showLiveKpis ? counts.newCount : '—'}</strong>
            </span>
            <span className="whitespace-nowrap">
              Đang thẩm định:{' '}
              <strong className="text-amber-700">{showLiveKpis ? counts.claimedCount : '—'}</strong>
            </span>
            <span className="whitespace-nowrap">
              Đã lập HĐ:{' '}
              <strong className="text-emerald-700">
                {showLiveKpis ? counts.convertedCount : '—'}
              </strong>
            </span>
          </div>
        </div>

        {/* Card 2: Active Contracts */}
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Hợp đồng đang mở</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {showLiveKpis && dashboard ? dashboard.activeContractsCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">HĐ</span>
              </p>
              {showLiveKpis && dueSoonContractsCount > 0 && (
                <Link
                  href="/contracts?dueSoon=1"
                  title="Xem danh sách hợp đồng đến hạn trong 7 ngày tới"
                  className="bank-focus mt-1.5 inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-sm font-bold text-[#991B1B] tabular-nums whitespace-nowrap hover:border-red-300 hover:bg-red-100"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  {dueSoonContractsCount} HĐ đến hạn &le;7 ngày
                </Link>
              )}
            </div>
            <div className="bank-tint-sq">
              <FileCheck2 className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] pt-3 text-sm">
            <span className="text-[#475569] whitespace-nowrap">Lãi BLDS &le;&nbsp;20%/năm</span>
            <Link
              href="/contracts"
              className="bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-md px-1 font-bold text-[#0F3D91] hover:underline whitespace-nowrap"
            >
              Tra cứu &amp; Tất toán <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Card 3: Sealed Vault Items */}
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Tài sản niêm phong két</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {showLiveKpis && dashboard ? dashboard.sealedVaultItemsCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">tài sản</span>
              </p>
            </div>
            <div className="bank-tint-sq is-sky">
              <LockKeyhole className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] pt-3 text-sm">
            <span className="font-bold text-emerald-700 whitespace-nowrap">
              Niêm phong két chống cháy
            </span>
            <Link
              href="/vault"
              className="bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-md px-1 font-bold text-[#0F3D91] hover:underline whitespace-nowrap"
            >
              Mở Sổ Két Sắt <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Card 4: Cash Vault & Daily Disbursement (Scope-aware title + tooltip with exact VND) */}
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">{cashVaultTitle}</p>
              <p className="mt-2 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {showLiveKpis && dashboard ? formatVnd(dashboard.cashVaultBalanceVnd) : '—'}
                </span>
              </p>
            </div>
            <div className="bank-tint-sq is-gold">
              <Banknote className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] pt-3 text-sm text-[#47546A] tabular-nums">
            <span
              className="whitespace-nowrap"
              title={
                showLiveKpis && dashboard
                  ? `Chi giải ngân trong ngày: ${formatVnd(dashboard.todayDisbursedVnd)}`
                  : undefined
              }
            >
              Chi ra:{' '}
              <strong className="text-[#0F172A]">
                {showLiveKpis && dashboard ? formatVndShort(dashboard.todayDisbursedVnd) : '—'}
              </strong>
            </span>
            <span
              className="whitespace-nowrap"
              title={
                showLiveKpis && dashboard
                  ? `Thu lãi & phí trong ngày: ${formatVnd(dashboard.todayCollectedInterestVnd)}`
                  : undefined
              }
            >
              Thu lãi/phí:{' '}
              <strong className="text-emerald-700">
                {showLiveKpis && dashboard
                  ? `+${formatVndShort(dashboard.todayCollectedInterestVnd)}`
                  : '—'}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Role Scope Notice */}
      {permissionNotice && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-sm font-semibold text-[#334155]"
        >
          <LockKeyhole className="h-4 w-4 shrink-0 text-[#0F3D91]" />
          <span>{permissionNotice}</span>
        </div>
      )}

      {/* Feedback Banner (AlertTriangle + role="alert" on error tone) */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold ${
            feedbackBanner.tone === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-[#991B1B]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {feedbackBanner.tone === 'error' ? (
              <AlertTriangle className="h-5 w-5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-md px-3 text-sm underline opacity-90 hover:opacity-100"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Live Online Lead Queue Table */}
      <section className="bank-panel overflow-hidden">
        <div className="border-b border-[var(--bank-line)] bg-[#F8FAFC] px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <PhoneCall className="h-5 w-5 shrink-0 text-[#0F3D91]" />
              <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                Hàng Đợi Yêu Cầu Thẩm Định Trực Tuyến
              </h2>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2.5 xl:w-auto">
              {/* Filter Tabs (Standardised status terms) */}
              <div className="inline-flex max-w-full flex-wrap rounded-xl border border-[#CBD5E1] bg-white p-1 text-sm">
                {(
                  [
                    { key: 'ALL', label: `Tất cả (${leads.length})` },
                    { key: 'NEW', label: `Mới tiếp nhận (${counts.newCount})` },
                    { key: 'CLAIMED', label: `Đang thẩm định (${counts.claimedCount})` },
                    { key: 'CONVERTED', label: `Đã lập HĐ (${counts.convertedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterTab(tab.key)}
                    className={`pos-btn bank-focus inline-flex min-h-[44px] items-center rounded-lg px-3 py-1.5 text-sm font-bold tabular-nums whitespace-nowrap ${
                      filterTab === tab.key
                        ? 'bg-[#0F3D91] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Search Input */}
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="search"
                  maxLength={120}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã #446, SĐT, tên khách..."
                  aria-label="Tìm kiếm phiếu Lead"
                  className="pos-input min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-[15px] text-[#0F172A] placeholder:text-[#64748B]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Mobile, Tablet & Small-Laptop Card Queue (<1280px) */}
        <div className="xl:hidden divide-y divide-[#E2E8F0]">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
              Đang tải hàng đợi thẩm định trực tuyến...
            </div>
          ) : !isApiLive ? (
            <div className="px-4 py-10 text-center text-[15px] font-semibold text-[#991B1B]">
              Mất kết nối tới Core API. Không hiển thị dữ liệu mẫu để bảo vệ an toàn giao dịch quầy.
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-base font-bold text-[#0F172A]">
                {canOriginateAndClaimLeads
                  ? 'Không có phiếu thẩm định nào khớp bộ lọc hiện tại'
                  : 'Hàng đợi Lead dành cho Giao dịch viên, Thẩm định viên và Cửa hàng trưởng'}
              </p>
            </div>
          ) : (
            filteredLeads.map((lead) => {
              const statusBadge = getLeadStatusBadge(lead.status);
              const isBusy = claimingLeadId === lead.id;
              const slaTone = getSlaRowTone(lead, nowTs);
              const isPhoneRevealed = revealedPhoneIds.has(lead.id);
              const actionDisabled = isBusy || !isApiLive || !canOriginateAndClaimLeads;

              return (
                <article
                  key={lead.id}
                  className={`p-4 space-y-3 border-l-[3px] ${
                    slaTone === 'urgent'
                      ? 'border-l-[var(--bank-red)] bg-red-50'
                      : slaTone === 'warning'
                        ? 'border-l-[#B45309] bg-amber-50'
                        : 'border-l-transparent bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="inline-block rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-extrabold text-[#0F3D91] whitespace-nowrap">
                        {lead.ticketCode}
                      </span>
                      <span
                        suppressHydrationWarning
                        className="text-sm text-[#475569] whitespace-nowrap"
                      >
                        {formatLeadTimestamp(lead.createdAtIso)}
                      </span>
                    </div>
                    <PosStatusBadge badge={statusBadge} />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-[#0F172A]">{lead.customerName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                        {isPhoneRevealed ? (
                          <a
                            href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                            className="bank-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-bold text-[#0F3D91] whitespace-nowrap"
                          >
                            <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                            {lead.phone}
                          </a>
                        ) : (
                          <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-sm font-bold text-[#334155] whitespace-nowrap">
                            <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#0F3D91]" />
                            {formatMaskedLeadPhone(lead.phone)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleRevealPhone(lead.id)}
                          aria-pressed={isPhoneRevealed}
                          aria-label={
                            isPhoneRevealed
                              ? `Ẩn số điện thoại của ${lead.customerName}`
                              : `Hiện số điện thoại của ${lead.customerName}`
                          }
                          className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] whitespace-nowrap"
                        >
                          {isPhoneRevealed ? (
                            <>
                              <EyeOff className="h-4 w-4 shrink-0" />
                              <span>Ẩn</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-4 w-4 shrink-0" />
                              <span>Hiện SĐT</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#334155]">
                        {formatShortBranchName(lead.branchName)}
                      </p>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                          {getAssetCategoryLabel(lead.assetCategory)}
                        </span>
                        <span className="text-[15px] font-bold text-[#0F172A]">
                          {lead.modelName}
                        </span>
                      </div>
                      <p className="text-[15px] font-semibold text-[#47546A] tabular-nums">
                        Đề xuất vay:{' '}
                        <span className="font-semibold text-[#991B1B] whitespace-nowrap">
                          {formatVnd(lead.estimatedLoanVnd)}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <AppraisalModeBadge mode={lead.appraisalMode} />
                        <SlaCountdownTimer
                          slaDeadlineIso={lead.slaDeadlineIso}
                          createdAtIso={lead.createdAtIso}
                          status={lead.status}
                          nowMsOverride={nowTs}
                        />
                      </div>
                    </div>
                  </div>

                  {lead.status === LeadStatus.CONVERTED ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                      <span className="text-sm font-bold text-emerald-800">Đã lập HĐ</span>
                      {lead.convertedContractCode && (
                        <Link
                          href={`/contracts?q=${encodeURIComponent(lead.convertedContractCode)}`}
                          className="bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-sm font-bold text-[#0F3D91] tabular-nums whitespace-nowrap"
                        >
                          {lead.convertedContractCode}
                          <ArrowRight className="h-4 w-4 shrink-0" />
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {lead.status === LeadStatus.NEW && (
                        <button
                          type="button"
                          disabled={actionDisabled}
                          onClick={() => void handleClaimLead(lead, false)}
                          className="pos-btn bank-btn bank-btn-ghost bank-focus disabled:opacity-50 whitespace-nowrap"
                        >
                          <UserPlus className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                          Nhận xử lý
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionDisabled}
                        onClick={() => {
                          if (lead.status === LeadStatus.NEW) {
                            void handleClaimLead(lead, true);
                          } else {
                            router.push(`/quick-pawn?leadId=${encodeURIComponent(lead.id)}`);
                          }
                        }}
                        className={`pos-btn bank-btn bank-btn-primary bank-focus disabled:opacity-50 whitespace-nowrap ${
                          lead.status !== LeadStatus.NEW ? 'sm:col-span-2' : ''
                        }`}
                      >
                        Lập HĐ ngay
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Operational Table (>=1280px — Fits 1280x800 with Zero Clipping) */}
        <div className="hidden xl:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-[15px]">
            <thead>
              <tr className="border-b border-[var(--bank-line)] bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                <th className="px-2.5 2xl:px-3.5 py-3 whitespace-nowrap">Mã phiếu</th>
                <th className="px-2.5 2xl:px-3.5 py-3 whitespace-nowrap">Khách hàng</th>
                <th className="px-2.5 2xl:px-3.5 py-3 whitespace-nowrap">
                  Tài sản &amp; Đề xuất vay
                </th>
                <th className="px-2.5 2xl:px-3.5 py-3 whitespace-nowrap">Hình thức &amp; PGD</th>
                <th className="px-2.5 2xl:px-3.5 py-3 whitespace-nowrap">SLA 3 phút</th>
                <th className="px-2.5 2xl:px-3.5 py-3 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                    Đang tải hàng đợi thẩm định trực tuyến...
                  </td>
                </tr>
              ) : !isApiLive ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-[15px] font-bold text-[#991B1B]"
                  >
                    Mất kết nối tới Core API nội bộ. Đã ẩn toàn bộ dữ liệu mẫu để tránh nhầm lẫn
                    nghiệp vụ tại quầy.
                  </td>
                </tr>
              ) : filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <div className="mx-auto max-w-lg space-y-2">
                      <Filter className="mx-auto h-7 w-7 text-[#64748B]" />
                      <p className="text-base font-bold text-[#0F172A]">
                        {canOriginateAndClaimLeads
                          ? 'Không có phiếu thẩm định nào khớp bộ lọc hiện tại'
                          : 'Hàng đợi Lead dành cho Giao dịch viên, Thẩm định viên và Cửa hàng trưởng'}
                      </p>
                      <p className="text-sm text-[#475569]">
                        Khi khách hàng gửi yêu cầu định giá tại{' '}
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-md px-1 font-bold text-[#0F3D91] underline"
                        >
                          Cổng Khách Hàng Cầm Đồ Thảo Ty <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                        , phiếu sẽ xuất hiện tức thì tại bảng này với đồng hồ SLA 3 phút.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const statusBadge = getLeadStatusBadge(lead.status);
                  const isBusy = claimingLeadId === lead.id;
                  const slaTone = getSlaRowTone(lead, nowTs);
                  const isPhoneRevealed = revealedPhoneIds.has(lead.id);
                  const actionDisabled = isBusy || !isApiLive || !canOriginateAndClaimLeads;

                  return (
                    <tr
                      key={lead.id}
                      className={`bank-row-hover ${
                        slaTone === 'urgent'
                          ? 'bg-red-50'
                          : slaTone === 'warning'
                            ? 'bg-amber-50'
                            : 'bg-white'
                      }`}
                    >
                      {/* Ticket & Created Time */}
                      <td
                        className={`px-2.5 2xl:px-3.5 py-3 align-top tabular-nums ${
                          slaTone === 'urgent'
                            ? 'shadow-[inset_3px_0_0_0_var(--bank-red)]'
                            : slaTone === 'warning'
                              ? 'shadow-[inset_3px_0_0_0_#B45309]'
                              : ''
                        }`}
                      >
                        <span className="inline-block rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-1 text-sm font-extrabold text-[#0F3D91] whitespace-nowrap">
                          {lead.ticketCode}
                        </span>
                        <p
                          suppressHydrationWarning
                          className="mt-1.5 text-sm text-[#475569] whitespace-nowrap"
                        >
                          {formatLeadTimestamp(lead.createdAtIso)}
                        </p>
                      </td>

                      {/* Customer & Masked Phone with Reveal Toggle */}
                      <td className="px-2.5 2xl:px-3.5 py-3 align-top">
                        <p className="text-[15px] font-bold text-[#0F172A]">{lead.customerName}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 tabular-nums">
                          {isPhoneRevealed ? (
                            <a
                              href={`tel:${lead.phone.replace(/\s+/g, '')}`}
                              className="bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-bold text-[#0F3D91] hover:underline whitespace-nowrap"
                            >
                              <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                              {lead.phone}
                            </a>
                          ) : (
                            <span className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-sm font-bold text-[#334155] whitespace-nowrap">
                              <PhoneCall className="h-3.5 w-3.5 shrink-0 text-[#0F3D91]" />
                              {formatMaskedLeadPhone(lead.phone)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleRevealPhone(lead.id)}
                            aria-pressed={isPhoneRevealed}
                            aria-label={
                              isPhoneRevealed
                                ? `Ẩn số điện thoại của ${lead.customerName}`
                                : `Hiện số điện thoại của ${lead.customerName}`
                            }
                            className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] whitespace-nowrap"
                          >
                            {isPhoneRevealed ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                <span>Ẩn</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5 shrink-0" />
                                <span>Hiện</span>
                              </>
                            )}
                          </button>
                        </div>
                        {lead.claimedByStaff && (
                          <p className="mt-1 text-sm text-[#47546A]">
                            <strong className="font-semibold text-[#0F172A]">
                              Phụ trách: {lead.claimedByStaff.replace(/^GDV[:\s]*/i, '').trim()}
                            </strong>
                          </p>
                        )}
                      </td>

                      {/* Asset & Loan */}
                      <td className="px-2.5 2xl:px-3.5 py-3 align-top max-w-[185px] 2xl:max-w-[240px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                            {getAssetCategoryLabel(lead.assetCategory)}
                          </span>
                          <span className="text-[15px] font-bold text-[#0F172A] leading-snug">
                            {lead.modelName}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[15px] font-semibold text-[#47546A] tabular-nums">
                          Đề xuất:{' '}
                          <span className="font-semibold text-[#991B1B] whitespace-nowrap">
                            {formatVnd(lead.estimatedLoanVnd)}
                          </span>
                        </p>
                        {lead.note && (
                          <p className="mt-1 text-sm text-[#475569] line-clamp-1">
                            Ghi chú: {lead.note}
                          </p>
                        )}
                      </td>

                      {/* Appraisal Mode & Branch */}
                      <td className="px-2.5 2xl:px-3.5 py-3 align-top space-y-1.5">
                        <AppraisalModeBadge mode={lead.appraisalMode} />
                        <p className="text-sm font-semibold text-[#334155] leading-snug">
                          {formatShortBranchName(lead.branchName)}
                        </p>
                      </td>

                      {/* SLA Countdown & Status */}
                      <td className="px-2.5 2xl:px-3.5 py-3 align-top">
                        <div className="flex flex-col items-start gap-1.5">
                          <SlaCountdownTimer
                            slaDeadlineIso={lead.slaDeadlineIso}
                            createdAtIso={lead.createdAtIso}
                            status={lead.status}
                            nowMsOverride={nowTs}
                          />
                          <PosStatusBadge badge={statusBadge} />
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-2.5 2xl:px-3.5 py-3 align-top text-right">
                        {lead.status === LeadStatus.CONVERTED ? (
                          <div className="inline-flex flex-col items-end gap-1.5">
                            <span className="text-sm font-bold text-emerald-700 whitespace-nowrap">
                              Đã lập HĐ
                            </span>
                            {lead.convertedContractCode ? (
                              <Link
                                href={`/contracts?q=${encodeURIComponent(lead.convertedContractCode)}`}
                                className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1.5 text-sm font-bold text-[#0F3D91] hover:bg-blue-100 tabular-nums whitespace-nowrap"
                              >
                                {lead.convertedContractCode}
                                <ArrowRight className="h-4 w-4 shrink-0" />
                              </Link>
                            ) : (
                              <Link
                                href="/contracts"
                                className="bank-focus inline-flex min-h-[44px] items-center rounded-md px-2 text-sm font-bold text-[#0F3D91] underline whitespace-nowrap"
                              >
                                Xem HĐ
                              </Link>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex min-w-[132px] flex-col items-stretch gap-1.5">
                            {lead.status === LeadStatus.NEW && (
                              <button
                                type="button"
                                disabled={actionDisabled}
                                title={
                                  !isApiLive
                                    ? 'Tạm khóa khi mất kết nối API'
                                    : !canOriginateAndClaimLeads
                                      ? 'Vai trò hiện tại không có quyền nhận xử lý Lead'
                                      : undefined
                                }
                                onClick={() => void handleClaimLead(lead, false)}
                                className="pos-btn bank-btn bank-btn-ghost bank-focus disabled:opacity-50 whitespace-nowrap"
                              >
                                <UserPlus className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
                                Nhận xử lý
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={actionDisabled}
                              title={
                                !isApiLive
                                  ? 'Tạm khóa khi mất kết nối API'
                                  : !canOriginateAndClaimLeads
                                    ? 'Vai trò hiện tại không có quyền lập hợp đồng'
                                    : undefined
                              }
                              onClick={() => {
                                if (lead.status === LeadStatus.NEW) {
                                  void handleClaimLead(lead, true);
                                } else {
                                  router.push(
                                    `/quick-pawn?leadId=${encodeURIComponent(lead.id)}`,
                                  );
                                }
                              }}
                              className="pos-btn bank-btn bank-btn-primary bank-focus disabled:opacity-50 whitespace-nowrap"
                            >
                              Lập HĐ ngay
                              <ArrowRight className="h-4 w-4 shrink-0" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Operational SLA Policy Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] bg-[#F8FAFC] px-5 py-3 text-sm text-[#47546A]">
          <span>
            Quy chuẩn Vận hành {BRAND_446.brandName}: tiếp nhận &amp; gọi xác nhận trong{' '}
            <strong className="text-[#0F172A]">3 phút</strong>; Thẩm định tận nơi áp dụng cho khoản
            vay từ{' '}
            <strong className="text-[#0F172A] whitespace-nowrap">
              {formatVndShort(BRAND_446.doorstepMinLoanVnd)}
            </strong>{' '}
            trong bán kính <strong className="text-[#0F172A]">{BRAND_446.doorstepMaxRadiusKm}km</strong>.
          </span>
          <span className="font-bold text-[#0F3D91] tabular-nums whitespace-nowrap">
            Hotline Đảm Bảo: {BRAND_446.hotlinePrimary}
          </span>
        </div>
      </section>
    </div>
  );
}

export default function PosCounterDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="bank-card p-10 text-center text-base font-semibold text-[#475569]">
          Đang đồng bộ Bàn Giao Dịch Quầy PGD &amp; Hàng Đợi SLA 3 Phút...
        </div>
      }
    >
      <PosCounterDashboardWorkspace />
    </Suspense>
  );
}
