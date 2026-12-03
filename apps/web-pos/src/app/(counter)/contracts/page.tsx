'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  StaffRole,
  normalizeAssetCategory,
  type CounterSettlementRequestDto,
  type PawnContractDetailDto,
} from '@webcamdo/contracts';
import { VndMoney, type VnLocalDate } from '@webcamdo/financial-engine';
import { formatVnd } from '@webcamdo/ui';
import {
  getContractStatusBadge,
  getCustodyStateBadge,
  isClosedContractStatus,
  isDisbursedOpenContractStatus,
  isInTermContractStatus,
  isRiskContractStatus,
  isSettleableContractStatus,
} from '@webcamdo/ui/pos';
import { canRoleAccessPosPath } from '@/lib/pos-auth-cookie';
import {
  PosApiError,
  fetchPosContractById,
  fetchPosContracts,
  settleCounterContract,
} from '@/lib/pos-api';
import {
  ASSET_CATEGORY_LIST,
  DISBURSEMENT_CHANNEL_LABELS,
  PAYMENT_CHANNEL_LABELS,
  formatDateVn,
  getAssetCategoryLabel,
  normalizeToVnIsoDate,
} from '@/lib/pos-constants';
import { PawnContractPrintSheet } from '@/components/pawn-contract-print-sheet';
import { PosStatusBadge } from '@/components/pos-badge';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  FilePlus2,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';

type ContractTab = 'ALL' | 'ACTIVE_GROUP' | 'DUE_SOON' | 'RISK_GROUP' | 'REDEEMED';

const DUE_SOON_WINDOW_DAYS = 7;

const COUNTER_SETTLEMENT_ROLES: readonly StaffRole[] = [
  StaffRole.TELLER,
  StaffRole.BRANCH_MANAGER,
  StaffRole.HO_ACCOUNTANT,
  StaffRole.SUPER_ADMIN,
];

const VN_ISO_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function getFallbackVnTodayIso(): VnLocalDate {
  return VN_ISO_DATE_FMT.format(new Date()) as VnLocalDate;
}

function addDaysToVnIsoDate(baseVn: string, days: number): string {
  const [y, m, d] = baseVn.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days))
    .toISOString()
    .slice(0, 10);
}

function formatShortBranchName(branchName: string): string {
  return branchName.split(/\s*[—–-]\s*/)[0]?.trim() || branchName;
}

function formatMaskedPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 4)} *** ${digits.slice(-3)}`;
}

function formatLiveVndDigits(rawDigits: string): string {
  const clean = rawDigits.replace(/^0+(?=\d)/, '');
  if (!clean) return '';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function parseVndInputWithGuard(inputValue: string): {
  readonly digits: string | null;
  readonly warning: string | null;
} {
  if (inputValue.includes('-')) {
    return {
      digits: null,
      warning: 'Không được nhập số âm (-). Vui lòng nhập số nguyên VNĐ dương.',
    };
  }
  if (inputValue.includes(',')) {
    return {
      digits: null,
      warning: 'Không nhập phần thập phân (,). Vui lòng nhập chẵn số nguyên VNĐ.',
    };
  }
  const stripped = inputValue.replace(/[.\s]/g, '');
  if (/[^\d]/.test(stripped)) {
    return {
      digits: null,
      warning: 'Chỉ chấp nhận chữ số nguyên VNĐ dương.',
    };
  }
  return {
    digits: stripped.slice(0, 12),
    warning: null,
  };
}

function canRedeemCustodyAtBranch(custodyState: CollateralCustodyState): boolean {
  return (
    custodyState === CollateralCustodyState.SEALED_AT_BRANCH_VAULT ||
    custodyState === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET
  );
}

function usePosModalDismiss(isOpen: boolean, isBusy: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>('[role="dialog"] [data-modal-autofocus]')
        ?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      opener?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
        return;
      }
      if (event.key === 'Tab') {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, isBusy, onClose]);
}

function ContractsManagementWorkspace() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const initialDueSoon = searchParams.get('dueSoon') === '1';
  const { selectedBranchId, activeOperator, isApiLive, reportApiHealth } = usePosSession();

  const canSettleContract = Boolean(
    activeOperator && COUNTER_SETTLEMENT_ROLES.includes(activeOperator.role),
  );
  const canOriginateContract = Boolean(
    activeOperator && canRoleAccessPosPath(activeOperator.role, '/quick-pawn'),
  );

  const [contracts, setContracts] = useState<readonly PawnContractDetailDto[]>([]);
  const [revealedPhoneIds, setRevealedPhoneIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [forbiddenError, setForbiddenError] = useState<string | null>(null);
  const [tab, setTab] = useState<ContractTab>(initialDueSoon ? 'DUE_SOON' : 'ALL');
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [onlyLocked, setOnlyLocked] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // H2 & M1: Request sequencing, AbortController, single-flight poll & mutation epoch
  const loadSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const pollInFlightRef = useRef<boolean>(false);
  const lastMutationEpochRef = useRef<number>(0);
  const quoteFetchAbortRef = useRef<AbortController | null>(null);

  // Settlement Modal State (H2: live quote refetch + expectedNextDueDateVn optimistic concurrency)
  const [settlementModal, setSettlementModal] = useState<{
    readonly contract: PawnContractDetailDto;
    readonly action: 'RENEW_PERIOD' | 'REDEEM_FULL';
    readonly idempotencyKey: string;
    readonly isRefreshingQuote: boolean;
    readonly modalNotice: string | null;
  } | null>(null);
  const [collectedAmountRaw, setCollectedAmountRaw] = useState<string>('');
  const [amountInputWarning, setAmountInputWarning] = useState<string | null>(null);
  const [paymentChannel, setPaymentChannel] = useState<DisbursementChannel>(
    DisbursementChannel.BRANCH_CASH,
  );
  const [staffNote, setStaffNote] = useState<string>('');
  const [isSettling, setIsSettling] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    readonly tone: 'success' | 'error';
    readonly text: string;
  } | null>(null);

  // Print Preview State
  const [printContract, setPrintContract] = useState<PawnContractDetailDto | null>(null);

  const toggleRevealPhone = useCallback((contractId: string) => {
    setRevealedPhoneIds((prev) => {
      const next = new Set(prev);
      if (next.has(contractId)) {
        next.delete(contractId);
      } else {
        next.add(contractId);
      }
      return next;
    });
  }, []);

  const loadContracts = useCallback(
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
      const mutationEpochAtStart = lastMutationEpochRef.current;

      try {
        const res = await fetchPosContracts({ branchId: selectedBranchId }, controller.signal);
        if (controller.signal.aborted || seq !== loadSeqRef.current || res.aborted) {
          return;
        }
        if (res.statusCode === 401) {
          return;
        }

        // H2 Fix: Drop silent poll responses that started before a counter settlement completed
        if (!silent || lastMutationEpochRef.current === mutationEpochAtStart) {
          setContracts(res.isLiveApi ? res.data : []);
        }

        reportApiHealth(res.isLiveApi);
        if (res.statusCode === 403) {
          setForbiddenError(
            res.errorMessage ?? 'Tài khoản hiện tại không đủ thẩm quyền xem danh sách hợp đồng này.',
          );
        } else {
          setForbiddenError(null);
        }
        setIsLoading(false);
        setIsRefreshing(false);
      } finally {
        if (activeAbortRef.current === controller) {
          pollInFlightRef.current = false;
        }
      }
    },
    [selectedBranchId, reportApiHealth],
  );

  useEffect(() => {
    setIsLoading(true);
    void loadContracts(false);
    return () => {
      activeAbortRef.current?.abort();
      quoteFetchAbortRef.current?.abort();
      pollInFlightRef.current = false;
    };
  }, [loadContracts]);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadContracts(true);
    }, 7000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadContracts(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loadContracts]);

  const authoritativeTodayVn = useMemo<VnLocalDate>(() => {
    const serverDate = contracts.find((c) => c.settlementQuote?.serverTodayVn)?.settlementQuote
      ?.serverTodayVn;
    return (serverDate as VnLocalDate | undefined) ?? getFallbackVnTodayIso();
  }, [contracts]);

  // Shared status-group helpers excluding DRAFT / PENDING_APPROVAL / APPROVED_AWAITING_DISBURSEMENT from disbursed principal!
  const metrics = useMemo(() => {
    let activePrincipal = VndMoney.ZERO;
    let activeCount = 0;
    let riskCount = 0;
    let lockedCount = 0;
    let redeemedCount = 0;
    let dueSoonCount = 0;

    const todayVn = authoritativeTodayVn;
    const dueSoonCutoffVn = addDaysToVnIsoDate(todayVn, DUE_SOON_WINDOW_DAYS);

    for (const c of contracts) {
      if (isDisbursedOpenContractStatus(c.status)) {
        activePrincipal = activePrincipal.add(
          VndMoney.of(c.outstandingPrincipalVnd ?? c.principalVnd),
        );
        if (c.liquidationLocked) {
          lockedCount += 1;
        }
        if (isRiskContractStatus(c.status)) {
          riskCount += 1;
        } else if (isInTermContractStatus(c.status)) {
          activeCount += 1;
          const normDue = normalizeToVnIsoDate(c.nextDueDateVn, todayVn);
          if (normDue >= todayVn && normDue <= dueSoonCutoffVn) {
            dueSoonCount += 1;
          }
        }
      } else if (c.status === ContractStatus.REDEEMED) {
        redeemedCount += 1;
      }
    }

    return { activePrincipal, activeCount, riskCount, lockedCount, redeemedCount, dueSoonCount };
  }, [contracts, authoritativeTodayVn]);

  // Apply search, category, and liquidation-lock filters FIRST so tab counts match displayed rows 100%
  const baseFilteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contracts.filter((c) => {
      if (onlyLocked && (!isDisbursedOpenContractStatus(c.status) || !c.liquidationLocked)) {
        return false;
      }
      if (
        categoryFilter !== 'ALL' &&
        normalizeAssetCategory(c.productCode) !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.contractCode.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.sealBarcode.toLowerCase().includes(q) ||
        c.collateralDescription.toLowerCase().includes(q) ||
        getAssetCategoryLabel(c.productCode).toLowerCase().includes(q) ||
        c.productCode.toLowerCase().includes(q)
      );
    });
  }, [contracts, searchQuery, onlyLocked, categoryFilter]);

  const tabCounts = useMemo(() => {
    const todayVn = authoritativeTodayVn;
    const dueSoonCutoffVn = addDaysToVnIsoDate(todayVn, DUE_SOON_WINDOW_DAYS);
    let activeGroup = 0;
    let dueSoon = 0;
    let riskGroup = 0;
    let redeemed = 0;

    for (const c of baseFilteredContracts) {
      if (isInTermContractStatus(c.status)) {
        activeGroup += 1;
        const normDue = normalizeToVnIsoDate(c.nextDueDateVn, todayVn);
        if (normDue >= todayVn && normDue <= dueSoonCutoffVn) {
          dueSoon += 1;
        }
      } else if (isRiskContractStatus(c.status)) {
        riskGroup += 1;
      } else if (c.status === ContractStatus.REDEEMED) {
        redeemed += 1;
      }
    }

    return {
      all: baseFilteredContracts.length,
      activeGroup,
      dueSoon,
      riskGroup,
      redeemed,
    };
  }, [baseFilteredContracts, authoritativeTodayVn]);

  const filteredContracts = useMemo(() => {
    const todayVn = authoritativeTodayVn;
    const dueSoonCutoffVn = addDaysToVnIsoDate(todayVn, DUE_SOON_WINDOW_DAYS);

    const matched = baseFilteredContracts.filter((c) => {
      if (tab === 'ACTIVE_GROUP') {
        return isInTermContractStatus(c.status);
      }
      if (tab === 'DUE_SOON') {
        if (!isInTermContractStatus(c.status)) return false;
        const normDue = normalizeToVnIsoDate(c.nextDueDateVn, todayVn);
        return normDue >= todayVn && normDue <= dueSoonCutoffVn;
      }
      if (tab === 'RISK_GROUP') {
        return isRiskContractStatus(c.status);
      }
      if (tab === 'REDEEMED') {
        return c.status === ContractStatus.REDEEMED;
      }
      return true;
    });

    if (tab === 'ACTIVE_GROUP' || tab === 'DUE_SOON') {
      return [...matched].sort((a, b) =>
        normalizeToVnIsoDate(a.nextDueDateVn, todayVn).localeCompare(
          normalizeToVnIsoDate(b.nextDueDateVn, todayVn),
        ),
      );
    }
    return matched;
  }, [baseFilteredContracts, tab, authoritativeTodayVn]);

  const closeSettlementModal = useCallback(() => {
    quoteFetchAbortRef.current?.abort();
    setSettlementModal(null);
    setAmountInputWarning(null);
  }, []);

  usePosModalDismiss(settlementModal !== null, isSettling, closeSettlementModal);

  // H2 Fix: Refetch live contract quote (`GET /pos/contracts/:id`) immediately on modal open
  const openSettlementModal = async (
    contract: PawnContractDetailDto,
    action: 'RENEW_PERIOD' | 'REDEEM_FULL',
  ) => {
    if (!isApiLive || !canSettleContract || !isSettleableContractStatus(contract.status)) {
      return;
    }
    if (action === 'REDEEM_FULL' && !canRedeemCustodyAtBranch(contract.custodyState)) {
      return;
    }

    quoteFetchAbortRef.current?.abort();
    const controller = new AbortController();
    quoteFetchAbortRef.current = controller;

    const initialQuote =
      action === 'REDEEM_FULL'
        ? contract.settlementQuote?.redemptionQuote
        : contract.settlementQuote?.renewalQuote;
    const idempotencyKey = `SETL-446-${crypto.randomUUID()}`;

    setSettlementModal({
      contract,
      action,
      idempotencyKey,
      isRefreshingQuote: true,
      modalNotice: null,
    });
    setCollectedAmountRaw(initialQuote?.totalDueVnd ?? '0');
    setAmountInputWarning(null);
    setStaffNote('');
    setPaymentChannel(DisbursementChannel.BRANCH_CASH);

    const freshRes = await fetchPosContractById(contract.id, controller.signal);
    if (controller.signal.aborted || freshRes.aborted) {
      return;
    }

    if (freshRes.isLiveApi && freshRes.data) {
      const liveContract = freshRes.data;
      setContracts((prev) => prev.map((item) => (item.id === liveContract.id ? liveContract : item)));

      if (!isSettleableContractStatus(liveContract.status)) {
        setSettlementModal(null);
        setFeedback({
          tone: 'error',
          text: `Hợp đồng ${liveContract.contractCode} vừa chuyển sang trạng thái "${getContractStatusBadge(liveContract.status).label}" — không thể thu tiền lại.`,
        });
        return;
      }

      const freshQuote =
        action === 'REDEEM_FULL'
          ? liveContract.settlementQuote?.redemptionQuote
          : liveContract.settlementQuote?.renewalQuote;
      const dueChanged = liveContract.nextDueDateVn !== contract.nextDueDateVn;

      setCollectedAmountRaw(freshQuote?.totalDueVnd ?? initialQuote?.totalDueVnd ?? '0');
      setSettlementModal({
        contract: liveContract,
        action,
        idempotencyKey,
        isRefreshingQuote: false,
        modalNotice: dueChanged
          ? 'Hợp đồng vừa được cập nhật — hệ thống đã tải lại báo giá mới nhất'
          : null,
      });
    } else {
      setSettlementModal((prev) =>
        prev
          ? {
              ...prev,
              isRefreshingQuote: false,
              modalNotice: freshRes.errorMessage ?? null,
            }
          : null,
      );
    }
  };

  const settlementBreakdown = useMemo(() => {
    if (!settlementModal) return null;
    const { contract, action } = settlementModal;
    const principal = VndMoney.of(contract.outstandingPrincipalVnd ?? contract.principalVnd);
    const quoteEnvelope = contract.settlementQuote;
    if (!quoteEnvelope) {
      return null;
    }

    const activeQuote =
      action === 'REDEEM_FULL' ? quoteEnvelope.redemptionQuote : quoteEnvelope.renewalQuote;
    const fullPayoff = VndMoney.of(quoteEnvelope.redemptionQuote.totalDueVnd);
    const totalDue = VndMoney.of(activeQuote.totalDueVnd);
    const maxAllowed = VndMoney.of(fullPayoff.toBigInt() * 2n);

    const standardNextCycleCutoff = addDaysToVnIsoDate(
      quoteEnvelope.serverTodayVn,
      contract.policySnapshot.cycleDays,
    );
    const normDue = normalizeToVnIsoDate(
      contract.nextDueDateVn,
      quoteEnvelope.serverTodayVn as VnLocalDate,
    );
    const isAlreadyAheadOfCycle =
      action === 'RENEW_PERIOD' && normDue > standardNextCycleCutoff;

    return {
      serverTodayVn: quoteEnvelope.serverTodayVn,
      principal,
      billedDays: activeQuote.billedDays,
      overdueDays: activeQuote.overdueDays,
      statutoryInterest: VndMoney.of(activeQuote.statutoryInterestVnd),
      appraisalFee: VndMoney.of(activeQuote.appraisalFeeVnd),
      storageFee: VndMoney.of(activeQuote.storageFeeVnd),
      overduePenalty: VndMoney.of(activeQuote.overduePenaltyVnd),
      totalDue,
      fullPayoff,
      maxAllowed,
      isAlreadyAheadOfCycle,
    };
  }, [settlementModal]);

  const collectedValidation = useMemo(() => {
    if (!settlementBreakdown) {
      return {
        enteredMoney: VndMoney.ZERO,
        overpayment: VndMoney.ZERO,
        errorText: null as string | null,
        isValid: false,
      };
    }
    if (amountInputWarning) {
      return {
        enteredMoney: VndMoney.ZERO,
        overpayment: VndMoney.ZERO,
        errorText: amountInputWarning,
        isValid: false,
      };
    }
    const cleanDigits = collectedAmountRaw.replace(/\D/g, '');
    if (!cleanDigits) {
      return {
        enteredMoney: VndMoney.ZERO,
        overpayment: VndMoney.ZERO,
        errorText: 'Vui lòng nhập số tiền thực thu từ khách hàng.',
        isValid: false,
      };
    }
    let enteredMoney: VndMoney;
    try {
      enteredMoney = VndMoney.of(cleanDigits);
    } catch {
      return {
        enteredMoney: VndMoney.ZERO,
        overpayment: VndMoney.ZERO,
        errorText: 'Số tiền thực thu không hợp lệ.',
        isValid: false,
      };
    }

    if (enteredMoney.toBigInt() < settlementBreakdown.totalDue.toBigInt()) {
      return {
        enteredMoney,
        overpayment: VndMoney.ZERO,
        errorText: `Số tiền thực thu không được thấp hơn nghĩa vụ đến hạn (${formatVnd(settlementBreakdown.totalDue)}).`,
        isValid: false,
      };
    }

    if (enteredMoney.toBigInt() > settlementBreakdown.maxAllowed.toBigInt()) {
      return {
        enteredMoney,
        overpayment: VndMoney.ZERO,
        errorText: `Số tiền vượt trần cho phép 200% tổng tất toán (${formatVnd(settlementBreakdown.maxAllowed)}). Vui lòng kiểm tra lại mệnh giá nhập.`,
        isValid: false,
      };
    }

    return {
      enteredMoney,
      overpayment: enteredMoney.subtract(settlementBreakdown.totalDue),
      errorText: null,
      isValid: true,
    };
  }, [collectedAmountRaw, settlementBreakdown, amountInputWarning]);

  const handleConfirmSettlement = async () => {
    if (
      !settlementModal ||
      settlementModal.isRefreshingQuote ||
      !settlementBreakdown ||
      !collectedValidation.isValid ||
      !isApiLive ||
      !canSettleContract ||
      !activeOperator
    ) {
      return;
    }

    lastMutationEpochRef.current += 1;
    setIsSettling(true);
    setFeedback(null);
    try {
      const expectedDueIso = normalizeToVnIsoDate(
        settlementModal.contract.nextDueDateVn,
        settlementBreakdown.serverTodayVn as VnLocalDate,
      );
      const payload: CounterSettlementRequestDto = {
        idempotencyKey: settlementModal.idempotencyKey,
        action: settlementModal.action,
        paymentChannel,
        amountVnd: collectedValidation.enteredMoney.toString(),
        expectedNextDueDateVn: expectedDueIso,
        staffNote:
          staffNote.trim() ||
          `${
            settlementModal.action === 'REDEEM_FULL'
              ? 'Tất toán gốc & chuộc tài sản tại quầy'
              : 'Đóng lãi & phí gia hạn kỳ mới tại quầy'
          } — ${activeOperator.fullName}`,
      };
      const updated = await settleCounterContract(settlementModal.contract.id, payload);
      lastMutationEpochRef.current += 1;
      setContracts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setFeedback({
        tone: 'success',
        text:
          settlementModal.action === 'REDEEM_FULL'
            ? `Đã tất toán thành công HĐ ${updated.contractCode} (${formatVnd(collectedValidation.enteredMoney)}). Vui lòng kiểm tra bàn giao tài sản cho khách!`
            : `Đã thu lãi & phí gia hạn HĐ ${updated.contractCode} (${formatVnd(collectedValidation.enteredMoney)}). Kỳ thanh toán mới: ${formatDateVn(updated.nextDueDateVn)} • Đã bật Khóa Thanh Lý!`,
      });
      setSettlementModal(null);
      setStaffNote('');
    } catch (err) {
      // H2 Fix: On 409 optimistic-concurrency conflict, display exact Vietnamese notice and reload fresh quote
      if (err instanceof PosApiError && err.statusCode === 409) {
        const conflictNotice =
          'Hợp đồng vừa được cập nhật — hệ thống đã tải lại báo giá mới nhất';
        setFeedback({
          tone: 'error',
          text: conflictNotice,
        });
        const freshRes = await fetchPosContractById(settlementModal.contract.id);
        void loadContracts(true);

        if (freshRes.isLiveApi && freshRes.data) {
          const freshContract = freshRes.data;
          setContracts((prev) =>
            prev.map((item) => (item.id === freshContract.id ? freshContract : item)),
          );
          if (isSettleableContractStatus(freshContract.status)) {
            const nextQuote =
              settlementModal.action === 'REDEEM_FULL'
                ? freshContract.settlementQuote?.redemptionQuote
                : freshContract.settlementQuote?.renewalQuote;
            setCollectedAmountRaw(nextQuote?.totalDueVnd ?? '0');
            setSettlementModal({
              contract: freshContract,
              action: settlementModal.action,
              idempotencyKey: `SETL-446-${crypto.randomUUID()}`,
              isRefreshingQuote: false,
              modalNotice: conflictNotice,
            });
          } else {
            setSettlementModal(null);
          }
        } else {
          setSettlementModal(null);
        }
        return;
      }

      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? `Lỗi hạch toán tất toán: ${err.message}`
            : 'Không thể xử lý giao dịch tại quầy.',
      });
    } finally {
      setIsSettling(false);
    }
  };

  if (printContract && isApiLive && activeOperator) {
    return (
      <PawnContractPrintSheet
        contract={printContract}
        operatorName={`${activeOperator.fullName} (${activeOperator.staffCode})`}
        onClose={() => setPrintContract(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bank-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
            Quản Lý Hợp Đồng Cầm Cố, Thu Lãi Gia Hạn &amp; Khóa Thanh Lý
          </h1>
          <p className="mt-1 text-[15px] text-[#475569]">
            Đồng bộ tức thời trạng thái <strong>Khóa Thanh Lý</strong> khi khách đóng phí qua
            VietQR hoặc thu tiền trực tiếp tại quầy PGD theo ngày hạch toán máy chủ Hội Sở.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadContracts(false)}
            disabled={isRefreshing}
            className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${isRefreshing ? 'animate-spin text-[#0F3D91]' : ''}`}
            />
            Đồng bộ HĐ
          </button>

          {canOriginateContract && (
            <Link
              href="/quick-pawn"
              className="bank-btn bank-btn-primary bank-focus px-4 text-sm"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              Mở Hợp Đồng Mới
            </Link>
          )}
        </div>
      </div>

      {/* 403 Permission Alert */}
      {forbiddenError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-[#991B1B]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>{forbiddenError}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Tổng dư nợ gốc đang cầm</p>
              <p className="mt-2 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? formatVnd(metrics.activePrincipal) : '—'}
                </span>
              </p>
            </div>
            <div className="bank-tint-sq is-gold">
              <Banknote className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Chỉ tính HĐ đã giải ngân đang mở
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Hợp đồng đang trong hạn</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? metrics.activeCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">hợp đồng</span>
              </p>
            </div>
            <div className="bank-tint-sq">
              <FileCheck2 className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B] tabular-nums">
            <span className="whitespace-nowrap">
              Sắp đến hạn &le;7 ngày:{' '}
              <strong className="text-[#991B1B]">
                {isApiLive && !isLoading ? metrics.dueSoonCount : '—'}
              </strong>
            </span>
            <span className="whitespace-nowrap">
              Đã tất toán:{' '}
              <strong className="text-[#0F172A]">
                {isApiLive && !isLoading ? metrics.redeemedCount : '—'}
              </strong>
            </span>
          </div>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Quá hạn / Chờ thanh lý</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? metrics.riskCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">hợp đồng</span>
              </p>
            </div>
            <div className="bank-tint-sq is-red">
              <AlertTriangle className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Tự động gỡ cảnh báo ngay khi thu phí
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Bảo vệ Khóa Thanh Lý (Đang mở)</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? metrics.lockedCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">HĐ đang khóa</span>
              </p>
            </div>
            <div className="bank-tint-sq is-sky">
              <ShieldCheck className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm font-semibold text-emerald-700">
            Chặn xuất bán thanh lý tự động
          </p>
        </div>
      </div>

      {/* AlertTriangle + role="alert" when error */}
      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold ${
            feedback.tone === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-[#991B1B]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {feedback.tone === 'error' ? (
              <AlertTriangle className="h-5 w-5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 underline opacity-90 hover:opacity-100"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Filter Bar & Contracts Table */}
      <section className="bank-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 sm:px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex max-w-full flex-wrap rounded-xl border border-[#CBD5E1] bg-white p-1 text-sm">
              {(
                [
                  { key: 'ALL', label: `Tất cả (${tabCounts.all})` },
                  { key: 'ACTIVE_GROUP', label: `Trong hạn (${tabCounts.activeGroup})` },
                  { key: 'DUE_SOON', label: `Sắp đến hạn (${tabCounts.dueSoon})` },
                  { key: 'RISK_GROUP', label: `Quá hạn (${tabCounts.riskGroup})` },
                  { key: 'REDEEMED', label: `Đã tất toán (${tabCounts.redeemed})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`pos-btn bank-focus inline-flex min-h-[44px] items-center rounded-lg px-2.5 py-1.5 text-sm font-bold tabular-nums whitespace-nowrap ${
                    tab === item.key
                      ? 'bg-[#0F3D91] text-white'
                      : item.key === 'DUE_SOON' && tabCounts.dueSoon > 0
                        ? 'text-[#991B1B] hover:text-[#7F1D1D]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.key === 'DUE_SOON' && tabCounts.dueSoon > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {item.label}
                    </span>
                  ) : (
                    item.label
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOnlyLocked((prev) => !prev)}
              className={`pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold whitespace-nowrap ${
                onlyLocked
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
              }`}
            >
              <Lock className="h-4 w-4 shrink-0" />
              Chỉ HĐ đã khóa TL
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
            <div className="flex items-center gap-2">
              <label
                htmlFor="contracts-category-filter"
                className="text-sm font-bold text-[#0F172A] whitespace-nowrap"
              >
                Danh mục:
              </label>
              <select
                id="contracts-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="pos-input min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white pl-3 pr-9 py-2 text-[15px] font-semibold text-[#0F172A]"
                aria-label="Lọc theo nhóm tài sản"
              >
                <option value="ALL">
                  Tất cả danh mục ({ASSET_CATEGORY_LIST.length})
                </option>
                {ASSET_CATEGORY_LIST.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.shortLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex-1 min-w-[220px] sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                maxLength={120}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã HĐ, SĐT, tên khách..."
                aria-label="Tìm kiếm hợp đồng"
                className="pos-input min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-[15px] text-[#0F172A]"
              />
            </div>
          </div>
        </div>

        {/* Mobile, Tablet & Small-Laptop Contract Cards (<1280px) */}
        <div className="xl:hidden divide-y divide-[#E2E8F0]">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
              Đang tải danh sách hợp đồng cầm cố...
            </div>
          ) : !isApiLive ? (
            <div className="px-4 py-10 text-center text-[15px] font-bold text-[#991B1B]">
              Mất kết nối tới Core API. Danh sách hợp đồng &amp; thao tác thu tiền tạm thời bị khóa
              để bảo vệ an toàn quỹ tiền mặt.
            </div>
          ) : filteredContracts.length === 0 ? (
            <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
              Không tìm thấy hợp đồng nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            filteredContracts.map((contract) => {
              const statusBadge = getContractStatusBadge(contract.status);
              const custodyBadge = getCustodyStateBadge(contract.custodyState);
              const totalMonthly = VndMoney.of(contract.monthlyInterestVnd).add(
                VndMoney.of(contract.monthlyFeeVnd),
              );
              const canSettleStatus = isSettleableContractStatus(contract.status);
              const hasQuote = Boolean(contract.settlementQuote);
              const renewDisabled = !isApiLive || !canSettleContract || !hasQuote;
              const redeemDisabled =
                renewDisabled || !canRedeemCustodyAtBranch(contract.custodyState);
              const isPhoneRevealed = revealedPhoneIds.has(contract.id);

              return (
                <article key={contract.id} className="p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="inline-block rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-extrabold text-[#0F3D91] whitespace-nowrap">
                        {contract.contractCode}
                      </span>
                      <span className="text-sm font-semibold text-[#334155]">
                        {formatShortBranchName(contract.branchName)}
                      </span>
                    </div>
                    <PosStatusBadge badge={statusBadge} />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tabular-nums">
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-[#0F172A]">
                        {contract.customerName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                          {isPhoneRevealed
                            ? contract.customerPhone
                            : formatMaskedPhone(contract.customerPhone)}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleRevealPhone(contract.id)}
                          aria-pressed={isPhoneRevealed}
                          aria-label={
                            isPhoneRevealed
                              ? `Ẩn SĐT của ${contract.customerName}`
                              : `Hiện SĐT của ${contract.customerName}`
                          }
                          className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF]"
                        >
                          {isPhoneRevealed ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5 shrink-0" />
                              <span>Ẩn</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span>Hiện SĐT</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-0.5 text-sm text-[#475569]">
                        CCCD: {contract.customerCccdMasked} • Hạn:{' '}
                        <strong className="text-[#0F172A]">
                          {formatDateVn(contract.nextDueDateVn)}
                        </strong>
                      </p>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                          {getAssetCategoryLabel(contract.productCode)}
                        </span>
                        <span className="text-[15px] font-bold text-[#0F172A]">
                          {contract.collateralDescription}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm text-[#475569]">
                        {contract.sealBarcode} • {contract.vaultBayCode} ({custodyBadge.label})
                      </p>
                      <p className="mt-1 text-base font-extrabold text-[#0F3D91]">
                        <span className="whitespace-nowrap">
                          Dư nợ: {formatVnd(contract.outstandingPrincipalVnd ?? contract.principalVnd)}
                        </span>{' '}
                        <span className="inline-block text-sm font-bold text-[#334155] whitespace-nowrap">
                          • Kỳ {contract.policySnapshot.cycleDays}N: {formatVnd(totalMonthly)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {canSettleStatus && (
                      <>
                        <button
                          type="button"
                          disabled={renewDisabled}
                          title={
                            !isApiLive
                              ? 'Tạm khóa khi mất kết nối API'
                              : !canSettleContract
                                ? 'Vai trò hiện tại không có quyền thu lãi / tất toán'
                                : undefined
                          }
                          onClick={() => void openSettlementModal(contract, 'RENEW_PERIOD')}
                          className="bank-btn bank-btn-ghost bank-focus min-h-[44px] flex-1 px-3 text-sm disabled:opacity-50 whitespace-nowrap"
                        >
                          <RotateCcw className="h-4 w-4 shrink-0" />
                          Thu lãi
                        </button>
                        <button
                          type="button"
                          disabled={redeemDisabled}
                          title={
                            !canRedeemCustodyAtBranch(contract.custodyState)
                              ? 'Tài sản đang lưu tại Kho Trung tâm HO — cần điều chuyển về PGD trước khi chuộc'
                              : !canSettleContract
                                ? 'Vai trò hiện tại không có quyền tất toán'
                                : undefined
                          }
                          onClick={() => void openSettlementModal(contract, 'REDEEM_FULL')}
                          className="bank-btn bank-btn-primary bank-focus min-h-[44px] flex-1 px-3 text-sm disabled:opacity-50 whitespace-nowrap"
                        >
                          <Banknote className="h-4 w-4 shrink-0" />
                          Tất toán
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={!isApiLive}
                      title={!isApiLive ? 'Tạm khóa in chứng từ khi mất kết nối API' : undefined}
                      onClick={() => setPrintContract(contract)}
                      className="bank-btn bank-btn-ghost bank-focus min-h-[44px] px-3.5 text-sm disabled:opacity-50 whitespace-nowrap"
                    >
                      <Printer className="h-4 w-4 shrink-0" />
                      In HĐ
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Compacted Desktop Contracts Table (`table-fixed w-full`) -> Zero horizontal scroll at 1280x800! */}
        <div className="hidden xl:block">
          <table className="w-full table-fixed border-collapse text-left text-[15px]">
            <colgroup>
              <col className="w-[138px] 2xl:w-[155px]" />
              <col className="w-[178px] 2xl:w-[210px]" />
              <col />
              <col className="w-[158px] 2xl:w-[190px]" />
              <col className="w-[144px] 2xl:w-[165px]" />
              <col className="w-[126px] 2xl:w-[140px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                <th className="px-2.5 py-3">Mã HĐ / PGD</th>
                <th className="px-2.5 py-3">Khách hàng</th>
                <th className="px-2.5 py-3">Tài sản &amp; Niêm phong</th>
                <th className="px-2.5 py-3 text-right">Dư nợ &amp; Phí kỳ</th>
                <th className="px-2 py-3">Trạng thái</th>
                <th className="px-2.5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                    Đang tải danh sách hợp đồng cầm cố...
                  </td>
                </tr>
              ) : !isApiLive ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-[15px] font-bold text-[#991B1B]"
                  >
                    Mất kết nối tới Core API. Không hiển thị dữ liệu mẫu để bảo vệ an toàn hạch toán
                    quầy PGD.
                  </td>
                </tr>
              ) : filteredContracts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                    Không tìm thấy hợp đồng nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredContracts.map((contract) => {
                  const statusBadge = getContractStatusBadge(contract.status);
                  const custodyBadge = getCustodyStateBadge(contract.custodyState);
                  const totalMonthly = VndMoney.of(contract.monthlyInterestVnd).add(
                    VndMoney.of(contract.monthlyFeeVnd),
                  );
                  const isClosed = isClosedContractStatus(contract.status);
                  const canSettleStatus = isSettleableContractStatus(contract.status);
                  const hasQuote = Boolean(contract.settlementQuote);
                  const renewDisabled = !isApiLive || !canSettleContract || !hasQuote;
                  const redeemDisabled =
                    renewDisabled || !canRedeemCustodyAtBranch(contract.custodyState);
                  const isPhoneRevealed = revealedPhoneIds.has(contract.id);

                  return (
                    <tr key={contract.id} className="bank-row-hover bg-white">
                      {/* Col 1: Contract Code & Branch */}
                      <td className="px-2.5 py-3 align-top tabular-nums">
                        <span className="inline-block rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-1 text-sm font-extrabold text-[#0F3D91] whitespace-nowrap">
                          {contract.contractCode}
                        </span>
                        <p className="mt-1.5 text-sm font-semibold text-[#334155] leading-snug break-words">
                          {formatShortBranchName(contract.branchName)}
                        </p>
                        <p className="mt-0.5 text-sm text-[#475569] leading-snug">
                          Hạn:{' '}
                          <strong className="text-[#0F172A] whitespace-nowrap">
                            {formatDateVn(contract.nextDueDateVn)}
                          </strong>
                        </p>
                      </td>

                      {/* Col 2: Customer + L11 Phone Masking Toggle */}
                      <td className="px-2.5 py-3 align-top tabular-nums">
                        <p className="text-[15px] font-bold text-[#0F172A] leading-snug break-words">
                          {contract.customerName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                            {isPhoneRevealed
                              ? contract.customerPhone
                              : formatMaskedPhone(contract.customerPhone)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleRevealPhone(contract.id)}
                            aria-pressed={isPhoneRevealed}
                            aria-label={
                              isPhoneRevealed
                                ? `Ẩn số điện thoại của ${contract.customerName}`
                                : `Hiện số điện thoại của ${contract.customerName}`
                            }
                            className="pos-btn bank-focus inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] whitespace-nowrap"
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
                        <p className="mt-0.5 text-sm text-[#64748B] break-all">
                          {contract.customerCccdMasked}
                        </p>
                      </td>

                      {/* Col 3: Collateral & Seal */}
                      <td className="px-2.5 py-3 align-top min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                            {getAssetCategoryLabel(contract.productCode)}
                          </span>
                          <span className="text-[15px] font-bold text-[#0F172A] leading-snug break-words">
                            {contract.collateralDescription}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-[#475569] tabular-nums break-words">
                          {contract.serialOrChassis}
                        </p>
                        <div className="mt-1.5 space-y-1">
                          <span className="inline-block max-w-full truncate rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-bold text-[#0F3D91] tabular-nums">
                            {contract.sealBarcode}
                          </span>
                          <p className="text-sm font-semibold text-[#475569] leading-snug break-words">
                            {contract.vaultBayCode} • {custodyBadge.label}
                          </p>
                        </div>
                      </td>

                      {/* Col 4: Principal & Monthly Charges */}
                      <td className="px-2.5 py-3 align-top text-right tabular-nums">
                        <p className="text-[15px] 2xl:text-base font-extrabold text-[#0F172A] whitespace-nowrap">
                          {formatVnd(contract.outstandingPrincipalVnd ?? contract.principalVnd)}
                        </p>
                        {contract.originalPrincipalVnd &&
                          contract.originalPrincipalVnd !==
                            (contract.outstandingPrincipalVnd ?? contract.principalVnd) && (
                            <p className="mt-0.5 text-sm text-[#64748B] leading-snug">
                              Gốc: {formatVnd(contract.originalPrincipalVnd)}
                            </p>
                          )}
                        <p className="mt-1 text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                          Kỳ {contract.policySnapshot.cycleDays}N: {formatVnd(totalMonthly)}
                        </p>
                        <p className="mt-0.5 text-sm text-[#64748B] whitespace-nowrap">
                          Lãi: {formatVnd(contract.monthlyInterestVnd)}
                        </p>
                        <p className="text-sm text-[#64748B] whitespace-nowrap">
                          Phí: {formatVnd(contract.monthlyFeeVnd)}
                        </p>
                      </td>

                      {/* Col 5: Status & Liquidation Lock */}
                      <td className="px-2 py-3 align-top">
                        <div className="flex flex-col items-start gap-1.5">
                          <PosStatusBadge badge={statusBadge} />
                          {isClosed ? null : contract.liquidationLocked ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-sm font-bold text-emerald-800 whitespace-nowrap">
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                              Đã khóa TL
                            </span>
                          ) : contract.status === ContractStatus.PENDING_LIQUIDATION ||
                            contract.status === ContractStatus.OVERDUE ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-sm font-bold text-[#991B1B] whitespace-nowrap">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              Mở khóa TL
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-sm text-[#64748B] whitespace-nowrap">
                              <Unlock className="h-3.5 w-3.5 shrink-0" />
                              Chưa khóa kỳ
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Col 6: Counter Actions (100% visible at 1280px!) */}
                      <td className="px-2.5 py-3 align-top text-right">
                        <div className="flex flex-col items-stretch gap-1.5">
                          {canSettleStatus && (
                            <>
                              <button
                                type="button"
                                disabled={renewDisabled}
                                title={
                                  !isApiLive
                                    ? 'Tạm khóa khi mất kết nối API'
                                    : !canSettleContract
                                      ? 'Vai trò hiện tại không có quyền thu lãi / tất toán'
                                      : undefined
                                }
                                onClick={() => void openSettlementModal(contract, 'RENEW_PERIOD')}
                                className="bank-btn bank-btn-ghost bank-focus min-h-[44px] px-2.5 text-sm disabled:opacity-50 whitespace-nowrap"
                              >
                                <RotateCcw className="h-4 w-4 shrink-0" />
                                Thu lãi
                              </button>

                              <button
                                type="button"
                                disabled={redeemDisabled}
                                title={
                                  !canRedeemCustodyAtBranch(contract.custodyState)
                                    ? 'Tài sản đang lưu tại Kho Trung tâm HO — cần điều chuyển về PGD trước khi tất toán'
                                    : !canSettleContract
                                      ? 'Vai trò hiện tại không có quyền tất toán'
                                      : undefined
                                }
                                onClick={() => void openSettlementModal(contract, 'REDEEM_FULL')}
                                className="bank-btn bank-btn-primary bank-focus min-h-[44px] px-2.5 text-sm disabled:opacity-50 whitespace-nowrap"
                              >
                                <Banknote className="h-4 w-4 shrink-0" />
                                Tất toán
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={!isApiLive}
                            onClick={() => setPrintContract(contract)}
                            className="bank-btn bank-btn-ghost bank-focus min-h-[44px] px-2.5 text-sm disabled:opacity-50 whitespace-nowrap"
                            title={
                              !isApiLive
                                ? 'Tạm khóa in chứng từ khi mất kết nối API'
                                : 'In Hợp đồng & Tem niêm phong'
                            }
                          >
                            <Printer className="h-4 w-4 shrink-0" />
                            In HĐ
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Counter Settlement Modal */}
      {settlementModal && settlementBreakdown && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="settle-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSettling) {
              closeSettlementModal();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[20px] border border-[var(--bank-line-strong)] bg-white shadow-[var(--shadow-pop)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4 text-[#0F172A]">
              <div className="min-w-0">
                <h2
                  id="settle-modal-title"
                  className="text-lg font-extrabold tracking-tight text-[#0F172A]"
                >
                  {settlementModal.action === 'REDEEM_FULL'
                    ? 'Tất Toán Dư Nợ Gốc & Bàn Giao Tài Sản'
                    : 'Thu Lãi & Phí Gia Hạn Kỳ Tiếp Theo'}
                </h2>
                <p className="mt-0.5 text-sm font-bold text-[#0F3D91] tabular-nums">
                  {settlementModal.contract.contractCode} • {settlementModal.contract.customerName}
                </p>
                <p className="mt-1 text-sm text-[#334155]">
                  Tài sản:{' '}
                  <strong className="text-[#0F172A]">
                    {getAssetCategoryLabel(settlementModal.contract.productCode)}
                  </strong>{' '}
                  — {settlementModal.contract.collateralDescription}
                </p>
                <p className="text-sm text-[#475569] tabular-nums">
                  Kỳ hiện tại: <strong>{formatDateVn(settlementModal.contract.nextDueDateVn)}</strong>{' '}
                  • Ngày hạch toán Hội Sở:{' '}
                  <strong>{formatDateVn(settlementBreakdown.serverTodayVn)}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={isSettling}
                onClick={closeSettlementModal}
                aria-label="Đóng cửa sổ"
                data-modal-autofocus
                className="pos-btn bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-50"
              >
                <X className="h-5 w-5 shrink-0" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-[15px]">
              {settlementModal.isRefreshingQuote && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-3.5 py-2.5 text-sm font-bold text-[#0F3D91]"
                >
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                  <span>Đang đồng bộ báo giá trực tiếp mới nhất từ Hội Sở...</span>
                </div>
              )}

              {settlementModal.modalNotice && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-950"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                  <span>{settlementModal.modalNotice}</span>
                </div>
              )}

              {settlementBreakdown.isAlreadyAheadOfCycle && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-950"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <span>
                    Hợp đồng hiện đã được gia hạn đến ngày{' '}
                    <strong>{formatDateVn(settlementModal.contract.nextDueDateVn)}</strong> (xa hơn
                    1 chu kỳ tiêu chuẩn). Vui lòng xác nhận khách hàng chủ động đóng trước thêm kỳ
                    mới.
                  </span>
                </div>
              )}

              {!isApiLive && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-[#991B1B]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Mất kết nối Core API — Đã khóa xác nhận thu tiền cho đến khi trực tuyến trở lại.
                  </span>
                </div>
              )}

              <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 tabular-nums">
                {settlementModal.action === 'REDEEM_FULL' && (
                  <div className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 text-[#475569]">Hoàn trả dư nợ gốc (TK 1311):</span>
                    <strong className="shrink-0 text-[#0F172A] whitespace-nowrap">
                      {formatVnd(settlementBreakdown.principal)}
                    </strong>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 text-[#475569]">
                    Lãi trong hạn BLDS ({settlementBreakdown.billedDays} ngày • TK 5151):
                  </span>
                  <strong className="shrink-0 text-[#0F172A] whitespace-nowrap">
                    {formatVnd(settlementBreakdown.statutoryInterest)}
                  </strong>
                </div>
                <div className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 text-[#475569]">Phí thẩm định tài sản (TK 5113):</span>
                  <strong className="shrink-0 text-[#0F172A] whitespace-nowrap">
                    {formatVnd(settlementBreakdown.appraisalFee)}
                  </strong>
                </div>
                <div className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 text-[#475569]">Phí bảo quản kho két (TK 5114):</span>
                  <strong className="shrink-0 text-[#0F172A] whitespace-nowrap">
                    {formatVnd(settlementBreakdown.storageFee)}
                  </strong>
                </div>
                {/* Unify overdue interest terminology */}
                {!settlementBreakdown.overduePenalty.isZero() && (
                  <div className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 font-semibold text-[#991B1B]">
                      Lãi quá hạn (150% BLDS) ({settlementBreakdown.overdueDays} ngày • TK 7111):
                    </span>
                    <strong className="shrink-0 text-[#991B1B] whitespace-nowrap">
                      {formatVnd(settlementBreakdown.overduePenalty)}
                    </strong>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 pt-3 text-base">
                  <span className="min-w-0 font-extrabold text-[#0F172A]">
                    Nghĩa vụ đến hạn theo máy chủ:
                  </span>
                  <span className="shrink-0 text-lg font-extrabold text-[#991B1B] whitespace-nowrap">
                    {formatVnd(settlementBreakdown.totalDue)}
                  </span>
                </div>
              </div>

              {/* Live formatted VND input rejecting '-' & ',' */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="settle-amount" className="text-sm font-bold text-[#0F172A]">
                    Số tiền thực thu (VNĐ) *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAmountInputWarning(null);
                      setCollectedAmountRaw(settlementBreakdown.totalDue.toString());
                    }}
                    className="pos-btn bank-focus inline-flex min-h-[44px] items-center rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] tabular-nums"
                  >
                    Đặt đúng nghĩa vụ ({formatVnd(settlementBreakdown.totalDue)})
                  </button>
                </div>
                <input
                  id="settle-amount"
                  type="text"
                  inputMode="numeric"
                  data-numeric="true"
                  required
                  value={formatLiveVndDigits(collectedAmountRaw)}
                  onChange={(e) => {
                    const parsed = parseVndInputWithGuard(e.target.value);
                    setAmountInputWarning(parsed.warning);
                    if (parsed.digits !== null) {
                      setCollectedAmountRaw(parsed.digits);
                    }
                  }}
                  className="pos-input bank-focus min-h-[48px] w-full rounded-xl border-2 border-[#0F3D91] bg-[#EEF4FF]/60 px-3.5 py-2.5 text-lg font-extrabold text-[#0F3D91] tabular-nums"
                />
                {collectedValidation.errorText ? (
                  <p role="alert" className="mt-1.5 text-sm font-bold text-[#991B1B]">
                    {collectedValidation.errorText}
                  </p>
                ) : collectedValidation.overpayment.isPositive() ? (
                  <p className="mt-1.5 text-sm font-semibold text-amber-800 tabular-nums">
                    Khách nộp dư{' '}
                    <strong>{formatVnd(collectedValidation.overpayment)}</strong> — hệ thống tự động
                    ghi Có TK 3388 (Tiền thừa chờ hoàn trả khách).
                  </p>
                ) : (
                  <p className="mt-1.5 text-sm text-[#475569] tabular-nums">
                    Xác nhận thực thu:{' '}
                    <strong className="text-[#0F172A]">
                      {formatVnd(collectedValidation.enteredMoney)}
                    </strong>
                  </p>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-bold text-[#0F172A]">
                  Phương thức thu tiền tại Quầy PGD
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      DisbursementChannel.BRANCH_CASH,
                      DisbursementChannel.BANK_TRANSFER,
                    ] as const
                  ).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPaymentChannel(ch)}
                      className={`pos-btn bank-focus min-h-[44px] rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold ${
                        paymentChannel === ch
                          ? 'border-[#0F3D91] bg-[#EEF4FF] text-[#0F3D91] ring-1 ring-[#0F3D91]'
                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {PAYMENT_CHANNEL_LABELS[ch] ?? DISBURSEMENT_CHANNEL_LABELS[ch]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="settle-note"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Ghi chú chứng từ thu ngân / xuất két (Lưu Sổ Cái kiểm toán)
                </label>
                <input
                  id="settle-note"
                  type="text"
                  maxLength={250}
                  value={staffNote}
                  onChange={(e) => setStaffNote(e.target.value)}
                  placeholder={
                    settlementModal.action === 'REDEEM_FULL'
                      ? 'Số phiếu thu / xác nhận kiểm tra tem & xuất trả khách...'
                      : 'Số phiếu thu tiền mặt hoặc mã FT ngân hàng tại quầy...'
                  }
                  className="pos-input min-h-[46px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-end">
                <button
                  type="button"
                  disabled={isSettling}
                  onClick={closeSettlementModal}
                  className="bank-btn bank-btn-ghost bank-focus px-5 text-sm whitespace-nowrap"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={
                    isSettling ||
                    settlementModal.isRefreshingQuote ||
                    !isApiLive ||
                    !canSettleContract ||
                    !collectedValidation.isValid
                  }
                  onClick={() => void handleConfirmSettlement()}
                  className="bank-btn bank-btn-accent bank-focus px-5 text-base disabled:opacity-50 whitespace-nowrap tabular-nums"
                >
                  {isSettling
                    ? 'Đang ghi Sổ Cái...'
                    : settlementModal.action === 'REDEEM_FULL'
                      ? `Xác nhận tất toán — ${formatVnd(collectedValidation.enteredMoney)}`
                      : `Xác nhận thu phí & gia hạn — ${formatVnd(collectedValidation.enteredMoney)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PosContractsPage() {
  return (
    <Suspense
      fallback={
        <div className="bank-card p-10 text-center text-base font-semibold text-[#475569]">
          Đang tải danh sách hợp đồng cầm cố &amp; trạng thái khóa thanh lý...
        </div>
      }
    >
      <ContractsManagementWorkspace />
    </Suspense>
  );
}
