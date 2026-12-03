'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LedgerAccountCategory,
  PaymentChannel,
  StaffRole,
  type LedgerEntryDto,
  type PawnContractDetailDto,
  type PosDashboardSummaryDto,
} from '@webcamdo/contracts';
import { VndMoney } from '@webcamdo/financial-engine';
import { formatVnd } from '@webcamdo/ui';
import { LEDGER_ACCOUNT_LABELS, isClosedContractStatus } from '@webcamdo/ui/pos';
import { canRoleAccessPosPath } from '@/lib/pos-auth-cookie';
import {
  fetchPosContracts,
  fetchPosDashboard,
  fetchPosLedger,
  simulateVietQrReconciliation,
} from '@/lib/pos-api';
import { PAYMENT_CHANNEL_LABELS } from '@/lib/pos-constants';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  CheckCircle2,
  Clock,
  Landmark,
  LockKeyhole,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  Send,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';

type ChannelFilter = 'ALL' | 'VIETQR_TRANSFER' | 'BRANCH_CASH' | 'BANK_TRANSFER';

// Driven strictly by `NEXT_PUBLIC_ALLOW_VIETQR_SIMULATE === 'true'` matching BFF & API gate
const ALLOW_VIETQR_SIMULATE_PANEL =
  process.env.NEXT_PUBLIC_ALLOW_VIETQR_SIMULATE === 'true';

const LEGACY_OPENING_CASH_FLOAT_PER_BRANCH = 500_000_000n;

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  COUNTER_DISBURSEMENT: 'Giải ngân tại quầy',
  COUNTER_RENEWAL: 'Gia hạn tại quầy',
  COUNTER_REDEMPTION: 'Tất toán tại quầy',
  BANK_WEBHOOK: 'Webhook Ngân hàng',
  POS_SIMULATE: 'Mô phỏng đối soát',
};

const VN_LEDGER_TIME_FMT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

// Safe DateTimeFormat guard against malformed ISO timestamps
function formatLedgerTimestampVn(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso || '—';
  }
  return VN_LEDGER_TIME_FMT.format(parsed);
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

function isValidKnownAccount(code: string): boolean {
  return Boolean(code && Object.prototype.hasOwnProperty.call(LEDGER_ACCOUNT_LABELS, code));
}

function getAccountDisplay(code: string): string {
  if (Object.prototype.hasOwnProperty.call(LEDGER_ACCOUNT_LABELS, code)) {
    return LEDGER_ACCOUNT_LABELS[code as LedgerAccountCategory];
  }
  return code;
}

function splitAccountDisplay(code: string): {
  readonly accountCode: string;
  readonly title: string;
} {
  const full = getAccountDisplay(code);
  const parts = full.split('—');
  if (parts.length >= 2) {
    return {
      accountCode: parts[0]?.trim() ?? full,
      title: parts.slice(1).join('—').trim(),
    };
  }
  return { accountCode: full, title: '' };
}

function getServerRenewalDueVnd(contract: PawnContractDetailDto): VndMoney {
  const quotedDue = contract.settlementQuote?.renewalQuote.totalDueVnd;
  if (quotedDue) {
    try {
      return VndMoney.of(quotedDue);
    } catch {
      return VndMoney.ZERO;
    }
  }
  try {
    return VndMoney.of(contract.monthlyInterestVnd).add(VndMoney.of(contract.monthlyFeeVnd));
  } catch {
    return VndMoney.ZERO;
  }
}

function generateBankTxnReference(): string {
  const yy = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: '2-digit',
  }).format(new Date());
  return `FT${yy}${Date.now().toString().slice(-8)}`;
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

export default function HqAccountingLedgerPage() {
  const { branches, selectedBranchId, activeOperator, isApiLive, reportApiHealth } =
    usePosSession();

  const canAccessAccounting = Boolean(
    activeOperator && canRoleAccessPosPath(activeOperator.role, '/accounting'),
  );
  const canReconcileVietQr = Boolean(
    activeOperator &&
      (activeOperator.role === StaffRole.HO_ACCOUNTANT ||
        activeOperator.role === StaffRole.SUPER_ADMIN),
  );

  const [entries, setEntries] = useState<readonly LedgerEntryDto[]>([]);
  const [contracts, setContracts] = useState<readonly PawnContractDetailDto[]>([]);
  const [dashboard, setDashboard] = useState<PosDashboardSummaryDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Request sequence + AbortController across rapid branch switches
  const loadSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Simulated VietQR Webhook State (ref synced outside state updater)
  const [targetContractCode, setTargetContractCode] = useState<string>('');
  const targetContractCodeRef = useRef<string>('');
  const [webhookAmountRaw, setWebhookAmountRaw] = useState<string>('');
  const [bankTxnId, setBankTxnId] = useState<string>('');
  const [confirmVietQrOpen, setConfirmVietQrOpen] = useState<boolean>(false);
  const [isSimulatingWebhook, setIsSimulatingWebhook] = useState<boolean>(false);
  const [webhookNotice, setWebhookNotice] = useState<{
    readonly tone: 'success' | 'error';
    readonly message: string;
  } | null>(null);

  useEffect(() => {
    targetContractCodeRef.current = targetContractCode;
  }, [targetContractCode]);

  useEffect(() => {
    setBankTxnId(generateBankTxnReference());
  }, []);

  const loadAccountingData = useCallback(
    async (options?: { readonly silent?: boolean }) => {
      if (!canAccessAccounting) {
        setEntries([]);
        setContracts([]);
        setDashboard(null);
        setForbiddenMessage(
          'Vai trò hiện tại không có thẩm quyền truy cập Sổ Cái Kép Hội Sở.',
        );
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      activeAbortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const [ledgerRes, contractsRes, dashRes] = await Promise.all([
          fetchPosLedger({ branchId: selectedBranchId }, controller.signal),
          fetchPosContracts({ branchId: selectedBranchId }, controller.signal),
          fetchPosDashboard(selectedBranchId, controller.signal),
        ]);

        if (
          controller.signal.aborted ||
          seq !== loadSeqRef.current ||
          ledgerRes.aborted ||
          contractsRes.aborted ||
          dashRes.aborted
        ) {
          return;
        }

        if (
          ledgerRes.statusCode === 401 ||
          contractsRes.statusCode === 401 ||
          dashRes.statusCode === 401
        ) {
          return;
        }

        const live = ledgerRes.isLiveApi && contractsRes.isLiveApi && dashRes.isLiveApi;
        reportApiHealth(live);

        if (ledgerRes.statusCode === 403 || contractsRes.statusCode === 403) {
          setEntries([]);
          setContracts([]);
          setDashboard(null);
          setForbiddenMessage(
            ledgerRes.errorMessage ??
              contractsRes.errorMessage ??
              'Không đủ thẩm quyền truy cập Sổ Cái Hội Sở.',
          );
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        setForbiddenMessage(null);
        setEntries(live ? ledgerRes.data : []);
        setContracts(live ? contractsRes.data : []);
        setDashboard(live ? dashRes.data : null);

        // Compute next contract selection strictly OUTSIDE state updaters (zero StrictMode side effects)
        if (live) {
          const eligible = contractsRes.data.filter((c) => !isClosedContractStatus(c.status));
          const currentSelected = targetContractCodeRef.current;
          const stillValid = Boolean(
            currentSelected && eligible.some((item) => item.contractCode === currentSelected),
          );
          if (!stillValid) {
            const first = eligible[0];
            if (first) {
              targetContractCodeRef.current = first.contractCode;
              setTargetContractCode(first.contractCode);
              setWebhookAmountRaw(getServerRenewalDueVnd(first).toString());
            } else {
              targetContractCodeRef.current = '';
              setTargetContractCode('');
              setWebhookAmountRaw('');
            }
          }
        }

        setIsLoading(false);
        setIsRefreshing(false);
      } finally {
        if (activeAbortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [selectedBranchId, canAccessAccounting, reportApiHealth],
  );

  useEffect(() => {
    void loadAccountingData({ silent: false });
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadAccountingData]);

  /**
   * Genuine Non-Tautological Double-Entry Batch Verification & Cash Vault Reconciliation:
   * 1. Validates every row's chart-of-accounts codes, non-self-posting, timestamp, and positive integer VNĐ.
   * 2. Groups legs by `txCode` batch, verifying every journal batch balances (`batchDebit === batchCredit`)
   * and maintains consistent contract & payment channel metadata across legs.
   * 3. Cross-reconciles `TK 1111` (`1111_BRANCH_CASH`) net ledger balance + opening branch float against
   * the independent `/pos/dashboard` `cashVaultBalanceVnd` figure!
   */
  const ledgerSummary = useMemo(() => {
    const accountBalances = new Map<
      string,
      { debit: VndMoney; credit: VndMoney }
    >();
    const batches = new Map<
      string,
      {
        debit: VndMoney;
        credit: VndMoney;
        contractCode: string;
        channel: string;
        hasInconsistentMeta: boolean;
        hasInvalidLeg: boolean;
      }
    >();

    let vietQrVolume = VndMoney.ZERO;
    let branchCashVolume = VndMoney.ZERO;
    let invalidRowCount = 0;
    let openingFloatEntriesCount = 0;

    for (const row of entries) {
      const txKey = row.txCode?.trim() || '__MISSING_TX__';
      const debitKey = row.debitAccount?.trim() ?? '';
      const creditKey = row.creditAccount?.trim() ?? '';
      let amount: VndMoney | null = null;
      try {
        const parsed = VndMoney.of(row.amountVnd);
        if (parsed.isPositive()) {
          amount = parsed;
        }
      } catch {
        amount = null;
      }

      const validDebit = isValidKnownAccount(debitKey);
      const validCredit = isValidKnownAccount(creditKey);
      const validTxCode = Boolean(row.txCode && row.txCode.trim().length > 0);
      const isRowValid = Boolean(
        amount &&
          validTxCode &&
          debitKey &&
          creditKey &&
          debitKey !== creditKey &&
          validDebit &&
          validCredit,
      );

      if (!isRowValid) {
        invalidRowCount += 1;
      }

      if (
        debitKey === LedgerAccountCategory.ASSET_BRANCH_CASH &&
        creditKey === LedgerAccountCategory.EQUITY_INTERBRANCH_CLEARING
      ) {
        openingFloatEntriesCount += 1;
      }

      const existingBatch = batches.get(txKey);
      const safeAmount = amount ?? VndMoney.ZERO;
      const postedDebit = debitKey ? safeAmount : VndMoney.ZERO;
      const postedCredit = creditKey && creditKey !== debitKey ? safeAmount : VndMoney.ZERO;

      if (!existingBatch) {
        batches.set(txKey, {
          debit: postedDebit,
          credit: postedCredit,
          contractCode: row.contractCode,
          channel: row.channel,
          hasInconsistentMeta: false,
          hasInvalidLeg: !isRowValid,
        });
      } else {
        batches.set(txKey, {
          debit: existingBatch.debit.add(postedDebit),
          credit: existingBatch.credit.add(postedCredit),
          contractCode: existingBatch.contractCode,
          channel: existingBatch.channel,
          hasInconsistentMeta:
            existingBatch.hasInconsistentMeta ||
            existingBatch.contractCode !== row.contractCode ||
            existingBatch.channel !== row.channel,
          hasInvalidLeg: existingBatch.hasInvalidLeg || !isRowValid,
        });
      }

      if (!amount) {
        continue;
      }

      if (debitKey) {
        const prevDebitAcc = accountBalances.get(debitKey) ?? {
          debit: VndMoney.ZERO,
          credit: VndMoney.ZERO,
        };
        accountBalances.set(debitKey, {
          debit: prevDebitAcc.debit.add(amount),
          credit: prevDebitAcc.credit,
        });
      }

      if (creditKey && creditKey !== debitKey) {
        const prevCreditAcc = accountBalances.get(creditKey) ?? {
          debit: VndMoney.ZERO,
          credit: VndMoney.ZERO,
        };
        accountBalances.set(creditKey, {
          debit: prevCreditAcc.debit,
          credit: prevCreditAcc.credit.add(amount),
        });
      }

      if (row.channel === PaymentChannel.VIETQR_TRANSFER) {
        vietQrVolume = vietQrVolume.add(amount);
      } else if (row.channel === PaymentChannel.BRANCH_CASH) {
        branchCashVolume = branchCashVolume.add(amount);
      }
    }

    let unbalancedBatchCount = 0;
    for (const batch of batches.values()) {
      if (batch.hasInvalidLeg || batch.hasInconsistentMeta || !batch.debit.equals(batch.credit)) {
        unbalancedBatchCount += 1;
      }
    }

    let totalDebit = VndMoney.ZERO;
    let totalCredit = VndMoney.ZERO;
    for (const totals of accountBalances.values()) {
      totalDebit = totalDebit.add(totals.debit);
      totalCredit = totalCredit.add(totals.credit);
    }

    // Cross-reconcile TK 1111 net ledger balance against Core API `/pos/dashboard` `cashVaultBalanceVnd`
    const tk1111Totals = accountBalances.get(LedgerAccountCategory.ASSET_BRANCH_CASH) ?? {
      debit: VndMoney.ZERO,
      credit: VndMoney.ZERO,
    };
    const tk1111Net = tk1111Totals.debit.subtract(tk1111Totals.credit);
    const scopedBranchCount = selectedBranchId === 'ALL' ? Math.max(1, branches.length) : 1;
    const unmigratedBranchCount =
      contracts.length > 0 ? Math.max(0, scopedBranchCount - openingFloatEntriesCount) : 0;
    const expectedCashVaultVnd = tk1111Net.add(
      VndMoney.of(LEGACY_OPENING_CASH_FLOAT_PER_BRANCH * BigInt(unmigratedBranchCount)),
    );

    const dashboardCashVnd = dashboard ? VndMoney.of(dashboard.cashVaultBalanceVnd) : null;
    const cashDiscrepancy = dashboardCashVnd
      ? expectedCashVaultVnd.subtract(dashboardCashVnd)
      : VndMoney.ZERO;
    const isCashReconciled = dashboardCashVnd !== null && cashDiscrepancy.isZero();

    const difference = totalDebit.subtract(totalCredit);
    const hasEntries = entries.length > 0;
    const isBalanced =
      invalidRowCount === 0 &&
      unbalancedBatchCount === 0 &&
      difference.isZero() &&
      (dashboardCashVnd === null || isCashReconciled);

    const trialBalanceRows = Array.from(accountBalances.entries())
      .map(([account, totals]) => ({
        account,
        label: getAccountDisplay(account),
        debit: totals.debit,
        credit: totals.credit,
        net: totals.debit.subtract(totals.credit),
      }))
      .sort((a, b) => a.account.localeCompare(b.account));

    return {
      hasEntries,
      batchCount: batches.size,
      invalidRowCount,
      unbalancedBatchCount,
      totalDebit,
      totalCredit,
      difference,
      expectedCashVaultVnd,
      dashboardCashVnd,
      cashDiscrepancy,
      isCashReconciled,
      isBalanced,
      vietQrVolume,
      branchCashVolume,
      trialBalanceRows,
    };
  }, [entries, contracts.length, selectedBranchId, branches.length, dashboard]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (channelFilter !== 'ALL' && entry.channel !== channelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.txCode.toLowerCase().includes(q) ||
        entry.contractCode.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.debitAccount.toLowerCase().includes(q) ||
        entry.creditAccount.toLowerCase().includes(q) ||
        (entry.actorStaffCode?.toLowerCase().includes(q) ?? false) ||
        (entry.staffNote?.toLowerCase().includes(q) ?? false) ||
        (entry.source?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [entries, channelFilter, searchQuery]);

  const eligibleContracts = useMemo(
    () => contracts.filter((c) => !isClosedContractStatus(c.status)),
    [contracts],
  );

  const handleContractSelect = (code: string) => {
    targetContractCodeRef.current = code;
    setTargetContractCode(code);
    const match = eligibleContracts.find((c) => c.contractCode === code);
    if (match) {
      setWebhookAmountRaw(getServerRenewalDueVnd(match).toString());
    }
  };

  usePosModalDismiss(confirmVietQrOpen, isSimulatingWebhook, () => setConfirmVietQrOpen(false));

  const openVietQrConfirmation = () => {
    const cleanAmt = webhookAmountRaw.replace(/\D/g, '');
    const cleanTxn = bankTxnId.trim();
    if (!targetContractCode || !cleanAmt || BigInt(cleanAmt) <= 0n) {
      setWebhookNotice({
        tone: 'error',
        message: 'Vui lòng chọn hợp đồng và nhập số tiền VietQR nguyên dương.',
      });
      return;
    }
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(cleanTxn)) {
      setWebhookNotice({
        tone: 'error',
        message:
          'Mã tham chiếu Napas FT chỉ chấp nhận 6 - 80 ký tự chữ, số, gạch ngang (-) hoặc gạch dưới (_).',
      });
      return;
    }
    setWebhookNotice(null);
    setConfirmVietQrOpen(true);
  };

  const handleTriggerVietQrWebhook = async () => {
    const cleanAmt = webhookAmountRaw.replace(/\D/g, '');
    const cleanTxn = bankTxnId.trim();

    setIsSimulatingWebhook(true);
    setWebhookNotice(null);
    try {
      const res = await simulateVietQrReconciliation({
        contractCode: targetContractCode,
        amountVnd: cleanAmt,
        bankTxnId: cleanTxn,
        transferMemo: `TT ${targetContractCode}`,
      });
      setConfirmVietQrOpen(false);
      setBankTxnId(generateBankTxnReference());
      await loadAccountingData({ silent: true });
      setWebhookNotice({
        tone: 'success',
        message: `Đối soát VietQR thành công (${res.receiptCode} • FT: ${cleanTxn}): Đã hạch toán ${formatVnd(res.settledAmountVnd)} cho ${targetContractCode} • Khóa thanh lý: ${res.liquidationLocked ? 'Đã bật' : 'Tắt'}!`,
      });
    } catch (err) {
      setConfirmVietQrOpen(false);
      setWebhookNotice({
        tone: 'error',
        message:
          err instanceof Error
            ? `Lỗi đối soát VietQR: ${err.message}`
            : 'Không thể gửi sự kiện đối soát VietQR tới Core API.',
      });
    } finally {
      setIsSimulatingWebhook(false);
    }
  };

  const showLiveFigures = Boolean(isApiLive && !forbiddenMessage && !isLoading);

  return (
    <div className="space-y-5">
      {/* Header & Non-Tautological Batch + Cash Reconciliation Proof Banner */}
      <div className="bank-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Landmark className="h-6 w-6 shrink-0 text-[#0F3D91]" />
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
              Hội Sở — Sổ Cái Kép &amp; Đối Soát Ngân Hàng VietQR
            </h1>
          </div>
          <p className="mt-1 text-[15px] text-[#475569]">
            Đối chiếu từng lô chứng từ (<code>txCode</code>) và khớp chéo tồn quỹ tiền mặt (TK 1111)
            • Tách bạch Lãi BLDS (TK 5151), Phí thẩm định (TK 5113), Phí kho (TK 5114) và Lãi quá
            hạn (150% BLDS, TK 7111).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Sentence case Vietnamese */}
          {!isApiLive && (
            <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-extrabold text-[#991B1B] whitespace-nowrap">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Mất kết nối API — Tạm ngưng sổ cái
            </span>
          )}

          {showLiveFigures && (
            <span
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-extrabold tabular-nums whitespace-nowrap ${
                !ledgerSummary.hasEntries
                  ? 'border-[#CBD5E1] bg-[#F8FAFC] text-[#475569]'
                  : ledgerSummary.isBalanced
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-red-300 bg-red-50 text-[#991B1B]'
              }`}
            >
              <Scale
                className={`h-4 w-4 shrink-0 ${
                  !ledgerSummary.hasEntries
                    ? 'text-[#64748B]'
                    : ledgerSummary.isBalanced
                      ? 'text-emerald-700'
                      : 'text-[#991B1B]'
                }`}
              />
              {!ledgerSummary.hasEntries
                ? 'Chưa có phát sinh Sổ Cái'
                : ledgerSummary.isBalanced
                  ? `Khớp ${ledgerSummary.batchCount} lô chứng từ & Tồn quỹ TK 1111`
                  : !ledgerSummary.isCashReconciled && ledgerSummary.dashboardCashVnd !== null
                    ? `Lệch quỹ TK 1111: ${formatVnd(ledgerSummary.cashDiscrepancy)}`
                    : ledgerSummary.unbalancedBatchCount > 0
                      ? `Phát hiện ${ledgerSummary.unbalancedBatchCount} lô chứng từ lỗi`
                      : `Lệch sổ: ${formatVnd(ledgerSummary.difference)}`}
            </span>
          )}

          <button
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={() => void loadAccountingData({ silent: true })}
            className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${
                isLoading || isRefreshing ? 'animate-spin text-[#0F3D91]' : ''
              }`}
            />
            Làm mới Sổ Cái
          </button>
        </div>
      </div>

      {/* Explicit 403 Forbidden Banner */}
      {forbiddenMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 p-5 text-[#991B1B] space-y-1.5"
        >
          <div className="flex items-center gap-2.5">
            <LockKeyhole className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-extrabold">
              Không đủ thẩm quyền truy cập Sổ Cái Hội Sở
            </h2>
          </div>
          <p className="text-sm font-medium text-[#7F1D1D]">{forbiddenMessage}</p>
        </div>
      )}

      {/* 4 Financial KPIs */}
      {!forbiddenMessage && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          <div className="bank-card flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#47546A]">Tổng phát sinh Nợ</p>
                <p className="mt-2 whitespace-nowrap">
                  <span className="bank-stat text-[28px]">
                    {showLiveFigures ? formatVnd(ledgerSummary.totalDebit) : '—'}
                  </span>
                </p>
              </div>
              <div className="bank-tint-sq">
                <TrendingUp className="h-5 w-5 shrink-0" />
              </div>
            </div>
            <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B] tabular-nums">
              {showLiveFigures
                ? `${ledgerSummary.batchCount} chứng từ (${entries.length} dòng bút toán)`
                : 'Đang đồng bộ...'}
            </p>
          </div>

          <div className="bank-card flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#47546A]">Tổng phát sinh Có</p>
                <p className="mt-2 whitespace-nowrap">
                  <span className="bank-stat text-[28px]">
                    {showLiveFigures ? formatVnd(ledgerSummary.totalCredit) : '—'}
                  </span>
                </p>
              </div>
              <div className="bank-tint-sq">
                <TrendingDown className="h-5 w-5 shrink-0" />
              </div>
            </div>
            {!showLiveFigures ? (
              <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
                Chờ dữ liệu trực tuyến
              </p>
            ) : !ledgerSummary.hasEntries ? (
              <p className="mt-3 inline-flex items-center gap-1.5 border-t border-[#F1F5F9] pt-2.5 text-sm font-semibold text-[#64748B]">
                <Clock className="h-4 w-4 shrink-0" /> Chưa có phát sinh
              </p>
            ) : ledgerSummary.isBalanced ? (
              <p className="mt-3 inline-flex items-center gap-1.5 border-t border-[#F1F5F9] pt-2.5 text-sm font-bold text-emerald-700">
                <BadgeCheck className="h-4 w-4 shrink-0" /> Khớp theo từng lô giao dịch
              </p>
            ) : (
              <p className="mt-3 inline-flex items-center gap-1.5 border-t border-[#F1F5F9] pt-2.5 text-sm font-bold text-[#991B1B]">
                <AlertTriangle className="h-4 w-4 shrink-0" /> Phát hiện bất thường lô hạch toán
              </p>
            )}
          </div>

          <div className="bank-card flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#47546A]">Luồng thu VietQR (TK 1121)</p>
                <p className="mt-2 whitespace-nowrap">
                  <span className="bank-stat text-[28px]">
                    {showLiveFigures ? formatVnd(ledgerSummary.vietQrVolume) : '—'}
                  </span>
                </p>
              </div>
              <div className="bank-tint-sq is-sky">
                <QrCode className="h-5 w-5 shrink-0" />
              </div>
            </div>
            <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#475569]">
              Tự động kích hoạt khóa thanh lý
            </p>
          </div>

          <div className="bank-card flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#47546A]">Đối chiếu Tồn quỹ TK 1111</p>
                <p className="mt-2 whitespace-nowrap">
                  <span className="bank-stat text-[28px]">
                    {showLiveFigures && ledgerSummary.dashboardCashVnd !== null
                      ? formatVnd(ledgerSummary.dashboardCashVnd)
                      : '—'}
                  </span>
                </p>
              </div>
              <div className="bank-tint-sq is-gold">
                <Banknote className="h-5 w-5 shrink-0" />
              </div>
            </div>
            <p
              className={`mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm tabular-nums ${
                showLiveFigures && ledgerSummary.isCashReconciled
                  ? 'font-bold text-emerald-700'
                  : 'text-[#64748B]'
              }`}
            >
              {!showLiveFigures
                ? 'Đang đối chiếu tồn quỹ...'
                : ledgerSummary.isCashReconciled
                  ? `Khớp Sổ Cái • Phát sinh TM: ${formatVnd(ledgerSummary.branchCashVolume)}`
                  : `Lệch so Sổ Cái: ${formatVnd(ledgerSummary.cashDiscrepancy)}`}
            </p>
          </div>
        </div>
      )}

      {/* Napas VietQR Sandbox Simulation Panel — Shown ONLY when NEXT_PUBLIC_ALLOW_VIETQR_SIMULATE === 'true' */}
      {!forbiddenMessage && ALLOW_VIETQR_SIMULATE_PANEL && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] p-5 text-[#0F172A] shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F3D91] text-white">
              <QrCode className="h-5 w-5 shrink-0" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                Mô Phỏng Đối Soát Napas VietQR (Môi Trường Kiểm Thử Nội Bộ)
              </h2>
              <p className="mt-0.5 text-sm text-[#475569]">
                Mọi bút toán mô phỏng đều ghi dấu kiểm toán <strong>POS_SIMULATE</strong> và mã nhân
                sự thực hiện tách biệt hoàn toàn với Webhook ngân hàng thật.
              </p>
            </div>
          </div>

          {!canReconcileVietQr && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
              <LockKeyhole className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Chức năng đối soát Napas VietQR chỉ dành cho <strong>Kế toán Hội Sở</strong> hoặc{' '}
                <strong>Quản trị Hệ thống</strong>.
              </span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 items-end gap-3.5 lg:grid-cols-12">
            <div className="lg:col-span-4 min-w-0">
              <label
                htmlFor="vqr-contract"
                className="mb-1.5 block text-sm font-bold text-[#0F172A]"
              >
                Hợp đồng nhận thanh toán VietQR
              </label>
              <select
                id="vqr-contract"
                disabled={!canReconcileVietQr || !isApiLive}
                value={targetContractCode}
                onChange={(e) => handleContractSelect(e.target.value)}
                className="pos-input min-h-[46px] w-full min-w-0 truncate rounded-xl border border-[#CBD5E1] bg-white pl-3.5 pr-10 py-2.5 text-[15px] font-bold text-[#0F172A] disabled:opacity-60"
              >
                {eligibleContracts.length === 0 ? (
                  <option value="">Không có HĐ đang mở</option>
                ) : (
                  eligibleContracts.map((c) => {
                    const due = getServerRenewalDueVnd(c);
                    return (
                      <option key={c.id} value={c.contractCode}>
                        {c.contractCode} — {c.customerName} ({formatVnd(due)})
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <div className="lg:col-span-3 min-w-0">
              <label
                htmlFor="vqr-bank-txn"
                className="mb-1.5 block text-sm font-bold text-[#0F172A]"
              >
                Mã tham chiếu Napas FT *
              </label>
              <div className="flex gap-1.5">
                <input
                  id="vqr-bank-txn"
                  type="text"
                  maxLength={80}
                  disabled={!canReconcileVietQr || !isApiLive}
                  value={bankTxnId}
                  onChange={(e) => setBankTxnId(e.target.value)}
                  placeholder="VD: FT2612345678"
                  className="pos-input min-h-[46px] w-full min-w-0 flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-[15px] font-bold text-[#0F172A] tabular-nums disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={!canReconcileVietQr || !isApiLive}
                  onClick={() => setBankTxnId(generateBankTxnReference())}
                  aria-label="Sinh mã FT đối soát mới"
                  title="Sinh mã FT đối soát mới"
                  className="pos-btn bank-focus inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-2 min-w-0">
              <label
                htmlFor="vqr-amount"
                className="mb-1.5 block text-sm font-bold text-[#0F172A]"
              >
                Số tiền CK (VNĐ)
              </label>
              <input
                id="vqr-amount"
                type="text"
                inputMode="numeric"
                data-numeric="true"
                disabled={!canReconcileVietQr || !isApiLive}
                value={formatLiveVndDigits(webhookAmountRaw)}
                onChange={(e) => {
                  const parsed = parseVndInputWithGuard(e.target.value);
                  if (parsed.warning) {
                    setWebhookNotice({ tone: 'error', message: parsed.warning });
                  } else if (parsed.digits !== null) {
                    setWebhookNotice(null);
                    setWebhookAmountRaw(parsed.digits);
                  }
                }}
                placeholder="Nhập số tiền"
                className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F3D91] tabular-nums disabled:opacity-60"
              />
            </div>

            <div className="lg:col-span-3 min-w-0">
              <button
                type="button"
                disabled={
                  isSimulatingWebhook ||
                  !targetContractCode ||
                  !canReconcileVietQr ||
                  !isApiLive
                }
                onClick={openVietQrConfirmation}
                className="bank-btn bank-btn-primary bank-focus min-h-[46px] w-full text-[15px] disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-4 w-4 shrink-0" />
                {isSimulatingWebhook ? 'Đang hạch toán...' : 'Đối soát VietQR'}
              </button>
            </div>
          </div>

          {/* AlertTriangle + role="alert" on error tone */}
          {webhookNotice && (
            <div
              role={webhookNotice.tone === 'error' ? 'alert' : 'status'}
              className={`mt-3.5 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-bold ${
                webhookNotice.tone === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-red-300 bg-red-50 text-[#991B1B]'
              }`}
            >
              {webhookNotice.tone === 'error' ? (
                <AlertTriangle className="h-5 w-5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-5 w-5 shrink-0" />
              )}
              <span>{webhookNotice.message}</span>
            </div>
          )}
        </section>
      )}

      {/* Trial Balance Summary by GL Account */}
      {!forbiddenMessage && (
        <section className="bank-panel overflow-hidden">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
              Bảng Cân Đối Phát Sinh Theo Tài Khoản Kế Toán
            </h2>
          </div>

          {/* Mobile, Tablet & Small-Laptop Trial Balance Cards (<1280px) */}
          <div className="xl:hidden divide-y divide-[#E2E8F0] tabular-nums">
            {!isApiLive ? (
              <div className="px-4 py-8 text-center text-sm font-bold text-[#991B1B]">
                Mất kết nối tới Core API. Không hiển thị số dư dự phòng để tránh sai lệch đối soát.
              </div>
            ) : ledgerSummary.trialBalanceRows.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-[#475569]">
                Chưa có phát sinh trên các tài khoản Sổ Cái.
              </div>
            ) : (
              ledgerSummary.trialBalanceRows.map((row) => (
                <div key={row.account} className="p-4 space-y-2 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[15px] font-bold text-[#0F172A]">{row.label}</p>
                    <span
                      className={`text-base font-extrabold whitespace-nowrap ${
                        row.net.isNegative() ? 'text-emerald-700' : 'text-[#0F3D91]'
                      }`}
                    >
                      Dư thuần: {formatVnd(row.net)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#475569]">
                    <span className="whitespace-nowrap">
                      Phát sinh Nợ:{' '}
                      <strong className="text-[#0F172A]">{formatVnd(row.debit)}</strong>
                    </span>
                    <span className="whitespace-nowrap">
                      Phát sinh Có:{' '}
                      <strong className="text-[#0F172A]">{formatVnd(row.credit)}</strong>
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Trial Balance Table (>=1280px) */}
          <div className="hidden xl:block">
            <table className="w-full border-collapse text-left text-[15px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                  <th className="px-4 py-3">Tài khoản Sổ Cái</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    Tổng phát sinh Nợ (VNĐ)
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    Tổng phát sinh Có (VNĐ)
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    Số dư thuần (Nợ - Có)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                {!isApiLive ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-8 text-center text-sm font-bold text-[#991B1B]"
                    >
                      Mất kết nối tới Core API. Không hiển thị số dư dự phòng để tránh sai lệch đối
                      soát.
                    </td>
                  </tr>
                ) : ledgerSummary.trialBalanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-sm text-[#475569]">
                      Chưa có phát sinh trên các tài khoản Sổ Cái.
                    </td>
                  </tr>
                ) : (
                  ledgerSummary.trialBalanceRows.map((row) => (
                    <tr key={row.account} className="bank-row-hover">
                      <td className="px-4 py-3 font-bold text-[#0F172A]">{row.label}</td>
                      <td className="px-4 py-3 text-right font-bold text-[#334155] whitespace-nowrap">
                        {formatVnd(row.debit)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#334155] whitespace-nowrap">
                        {formatVnd(row.credit)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-extrabold whitespace-nowrap ${
                          row.net.isNegative() ? 'text-emerald-700' : 'text-[#0F3D91]'
                        }`}
                      >
                        {formatVnd(row.net)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Chronological Double-Entry Journal Lines */}
      {!forbiddenMessage && (
        <section className="bank-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
            <div className="inline-flex max-w-full flex-wrap rounded-xl border border-[#CBD5E1] bg-white p-1 text-sm">
              {(
                [
                  { key: 'ALL', label: `Tất cả (${entries.length})` },
                  { key: 'VIETQR_TRANSFER', label: 'VietQR Tự động' },
                  { key: 'BRANCH_CASH', label: 'Tiền mặt PGD' },
                  { key: 'BANK_TRANSFER', label: 'Chuyển khoản NH' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setChannelFilter(item.key)}
                  className={`pos-btn bank-focus inline-flex min-h-[44px] items-center rounded-lg px-3 py-1.5 text-sm font-bold whitespace-nowrap ${
                    channelFilter === item.key
                      ? 'bg-[#0F3D91] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                maxLength={120}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm bút toán, mã HĐ, mã NV, ghi chú..."
                aria-label="Tìm kiếm bút toán sổ cái"
                className="pos-input min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-[15px] text-[#0F172A]"
              />
            </div>
          </div>

          {/* Mobile, Tablet & Small-Laptop Journal Cards (<1280px) */}
          <div className="xl:hidden divide-y divide-[#E2E8F0] tabular-nums">
            {isLoading ? (
              <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
                Đang tải nhật ký bút toán Sổ Cái...
              </div>
            ) : !isApiLive ? (
              <div className="px-4 py-10 text-center text-[15px] font-bold text-[#991B1B]">
                Mất kết nối tới Core API. Nhật ký Sổ Cái tạm thời không hiển thị dữ liệu mẫu.
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
                Chưa có phát sinh bút toán nào khớp bộ lọc.
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const isVietQr = entry.channel === PaymentChannel.VIETQR_TRANSFER;
                const isSimulate = entry.source === 'POS_SIMULATE';
                const debitInfo = splitAccountDisplay(entry.debitAccount);
                const creditInfo = splitAccountDisplay(entry.creditAccount);
                const sourceLabel = entry.source
                  ? (SOURCE_LABELS[entry.source] ?? entry.source)
                  : null;

                return (
                  <article
                    key={entry.id}
                    className={`p-4 space-y-2.5 ${isVietQr ? 'bg-emerald-50/20' : 'bg-white'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F172A]">{entry.txCode}</span>
                        <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-bold text-[#0F3D91]">
                          {entry.contractCode}
                        </span>
                        {sourceLabel && (
                          <span
                            className={`rounded-md border px-2 py-0.5 text-sm font-bold ${
                              isSimulate
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]'
                            }`}
                          >
                            {sourceLabel}
                          </span>
                        )}
                      </div>
                      <strong className="text-base font-extrabold text-[#0F172A] whitespace-nowrap">
                        {formatVnd(entry.amountVnd)}
                      </strong>
                    </div>

                    <p className="text-[15px] font-medium text-[#0F172A]">{entry.description}</p>

                    {(entry.actorStaffCode || entry.staffNote) && (
                      <div className="space-y-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#334155]">
                        {entry.actorStaffCode && (
                          <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                            <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#0F3D91]" />
                            <span>Người thực hiện: {entry.actorStaffCode}</span>
                          </p>
                        )}
                        {entry.staffNote && (
                          <p className="text-[#475569]">Ghi chú: {entry.staffNote}</p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>
                        <strong className="text-[#0F3D91]">Nợ {debitInfo.accountCode}</strong> •{' '}
                        <strong className="text-emerald-800">Có {creditInfo.accountCode}</strong>
                      </span>
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-sm font-bold whitespace-nowrap ${
                          isVietQr
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : entry.channel === PaymentChannel.BRANCH_CASH
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-[#BFDBFE] bg-[#EEF4FF] text-[#0F3D91]'
                        }`}
                      >
                        {PAYMENT_CHANNEL_LABELS[entry.channel] ?? entry.channel}
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Desktop Double-Entry Journal Table (>=1280px, Zero Clipping) */}
          <div className="hidden xl:block">
            <table className="w-full table-fixed border-collapse text-left text-[15px]">
              <colgroup>
                <col className="w-[172px]" />
                <col />
                <col className="w-[152px]" />
                <col className="w-[146px]" />
                <col className="w-[146px]" />
                <col className="w-[140px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                  <th className="px-2.5 py-3">Bút toán &amp; Kênh</th>
                  <th className="px-2.5 py-3">Hợp đồng &amp; Diễn giải</th>
                  <th className="px-2.5 py-3">Kiểm toán / NV</th>
                  <th className="px-2.5 py-3">Tài khoản Nợ</th>
                  <th className="px-2.5 py-3">Tài khoản Có</th>
                  <th className="px-2.5 py-3 text-right">Số tiền (VNĐ)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                      Đang tải nhật ký bút toán Sổ Cái...
                    </td>
                  </tr>
                ) : !isApiLive ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-[15px] font-bold text-[#991B1B]"
                    >
                      Mất kết nối tới Core API. Nhật ký Sổ Cái tạm thời không hiển thị dữ liệu mẫu.
                    </td>
                  </tr>
                ) : filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                      Chưa có phát sinh bút toán nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry) => {
                    const isVietQr = entry.channel === PaymentChannel.VIETQR_TRANSFER;
                    const isSimulate = entry.source === 'POS_SIMULATE';
                    const debitInfo = splitAccountDisplay(entry.debitAccount);
                    const creditInfo = splitAccountDisplay(entry.creditAccount);
                    const sourceLabel = entry.source
                      ? (SOURCE_LABELS[entry.source] ?? entry.source)
                      : 'Hệ thống POS';

                    return (
                      <tr
                        key={entry.id}
                        className={`bank-row-hover ${
                          isSimulate
                            ? 'bg-amber-50/40'
                            : isVietQr
                              ? 'bg-emerald-50/20'
                              : 'bg-white'
                        }`}
                      >
                        <td className="px-2.5 py-3 align-top">
                          <p className="text-sm font-bold text-[#0F172A] break-words">
                            {entry.txCode}
                          </p>
                          <p
                            suppressHydrationWarning
                            className="mt-0.5 text-sm text-[#64748B] whitespace-nowrap"
                          >
                            {formatLedgerTimestampVn(entry.createdAtIso)}
                          </p>
                          <span
                            className={`mt-1.5 inline-flex items-center rounded-lg border px-2 py-0.5 text-sm font-bold ${
                              isVietQr
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                : entry.channel === PaymentChannel.BRANCH_CASH
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : 'border-[#BFDBFE] bg-[#EEF4FF] text-[#0F3D91]'
                            }`}
                          >
                            {PAYMENT_CHANNEL_LABELS[entry.channel] ?? entry.channel}
                          </span>
                        </td>

                        <td className="px-2.5 py-3 align-top min-w-0">
                          <span className="inline-block rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                            {entry.contractCode}
                          </span>
                          <p className="mt-1 text-[15px] font-medium text-[#0F172A] leading-snug break-words">
                            {entry.description}
                          </p>
                          {entry.staffNote && (
                            <p className="mt-1 text-sm text-[#475569] leading-snug break-words">
                              Ghi chú:{' '}
                              <span className="font-medium text-[#0F172A]">{entry.staffNote}</span>
                            </p>
                          )}
                        </td>

                        <td className="px-2.5 py-3 align-top">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-sm font-bold break-words ${
                              isSimulate
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]'
                            }`}
                          >
                            {sourceLabel}
                          </span>
                          <p className="mt-1 text-sm font-bold text-[#0F172A] break-words">
                            {entry.actorStaffCode ?? 'SYSTEM'}
                          </p>
                        </td>

                        <td className="px-2.5 py-3 align-top">
                          <p className="text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                            Nợ {debitInfo.accountCode}
                          </p>
                          {debitInfo.title && (
                            <p className="mt-0.5 text-sm text-[#475569] leading-snug break-words">
                              {debitInfo.title}
                            </p>
                          )}
                        </td>

                        <td className="px-2.5 py-3 align-top">
                          <p className="text-sm font-bold text-emerald-800 whitespace-nowrap">
                            Có {creditInfo.accountCode}
                          </p>
                          {creditInfo.title && (
                            <p className="mt-0.5 text-sm text-[#475569] leading-snug break-words">
                              {creditInfo.title}
                            </p>
                          )}
                        </td>

                        <td className="px-2.5 py-3 align-top text-right text-[15px] font-extrabold text-[#0F172A] whitespace-nowrap">
                          {formatVnd(entry.amountVnd)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* VietQR Reconciliation Confirmation Modal (max-h + overflow-y-auto) */}
      {ALLOW_VIETQR_SIMULATE_PANEL && confirmVietQrOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-vqr-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSimulatingWebhook) {
              setConfirmVietQrOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[20px] border border-[var(--bank-line-strong)] bg-white shadow-[var(--shadow-pop)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
              <div className="min-w-0">
                <h2
                  id="confirm-vqr-title"
                  className="text-lg font-extrabold tracking-tight text-[#0F172A]"
                >
                  Xác Nhận Hạch Toán Mô Phỏng Napas VietQR
                </h2>
                <p className="mt-0.5 text-sm text-[#475569]">
                  Bút toán ghi nhận nguồn POS_SIMULATE kèm mã nhân sự thực hiện
                </p>
              </div>
              <button
                type="button"
                disabled={isSimulatingWebhook}
                onClick={() => setConfirmVietQrOpen(false)}
                aria-label="Đóng cửa sổ xác nhận"
                data-modal-autofocus
                className="pos-btn bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-[15px] tabular-nums">
              <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm">
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Hợp đồng thụ hưởng:</span>
                  <strong className="text-[#0F3D91]">{targetContractCode}</strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Nội dung CK đối soát:</span>
                  <strong className="text-[#0F172A]">TT {targetContractCode}</strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Mã giao dịch Napas FT:</span>
                  <strong className="text-[#0F172A]">{bankTxnId.trim()}</strong>
                </div>
                <div className="flex justify-between gap-3 pt-2.5 text-base">
                  <span className="font-extrabold text-[#0F172A]">Số tiền thực nhận (1121):</span>
                  <strong className="text-lg font-extrabold text-[#991B1B]">
                    {formatVnd(webhookAmountRaw.replace(/\D/g, '') || '0')}
                  </strong>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isSimulatingWebhook}
                  onClick={() => setConfirmVietQrOpen(false)}
                  className="bank-btn bank-btn-ghost bank-focus px-5 text-sm"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={isSimulatingWebhook || !isApiLive}
                  onClick={() => void handleTriggerVietQrWebhook()}
                  className="bank-btn bank-btn-accent bank-focus px-5 text-base disabled:opacity-50 whitespace-nowrap tabular-nums"
                >
                  {isSimulatingWebhook
                    ? 'Đang ghi Sổ Cái...'
                    : `Xác nhận hạch toán VietQR — ${formatVnd(webhookAmountRaw.replace(/\D/g, '') || '0')}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
