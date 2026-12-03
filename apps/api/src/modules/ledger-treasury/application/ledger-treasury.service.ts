import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  LedgerAccountCategory,
  type LedgerEntryDto,
  type PaymentChannel,
} from '@webcamdo/contracts';
import {
  VndMoney,
  type ClockProvider,
  type PeriodChargeBreakdown,
} from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import {
  getOptionalRequestContext,
  resolveScopedBranchFilter,
} from '../../../common/context/request-context';
import {
  assertNoCiphertextEnvelope,
  sanitizeCleanText,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import type {
  PersistedStoreState,
  StoredLedgerEntryRecord,
} from '../../../common/store/store.types';
import { BranchesService } from '../../iam-org';

const VALID_LEDGER_ACCOUNTS = new Set<string>(Object.values(LedgerAccountCategory));

export interface DoubleEntryLegInput {
  readonly description: string;
  readonly debitAccount: LedgerAccountCategory;
  readonly creditAccount: LedgerAccountCategory;
  readonly amount: VndMoney;
}

@Injectable()
export class LedgerTreasuryService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(BranchesService) private readonly branchesService: BranchesService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
  ) {}

  public listLedgerEntries(filters?: {
    branchId?: string;
    contractCode?: string;
  }): LedgerEntryDto[] {
    const branchScope = resolveScopedBranchFilter(filters?.branchId, (id) =>
      this.branchesService.resolveBranch(id),
    );

    return this.store.read((state) => {
      const matched = state.ledgerEntries.filter((entry) => {
        if (branchScope.mode === 'ALLOWED_SET' && !branchScope.branchIds.has(entry.branchId)) {
          return false;
        }
        if (filters?.contractCode && filters.contractCode.trim().length > 0) {
          if (entry.contractCode.toUpperCase() !== filters.contractCode.trim().toUpperCase()) {
            return false;
          }
        }
        return true;
      });

      return [...matched].reverse().map((row) => ({
        id: row.id,
        txCode: row.txCode,
        contractCode: row.contractCode,
        createdAtIso: row.createdAtIso,
        description: row.description,
        debitAccount: row.debitAccount,
        creditAccount: row.creditAccount,
        amountVnd: row.amountVnd,
        channel: row.channel,
        ...(row.actorStaffCode !== undefined ? { actorStaffCode: row.actorStaffCode } : {}),
        ...(row.source !== undefined ? { source: row.source } : {}),
        ...(row.staffNote !== undefined ? { staffNote: row.staffNote } : {}),
      }));
    });
  }

  /**
   * Appends a strictly balanced double-entry journal batch inside an active store transaction.
   * Records actorStaffCode, source, and staffNote audit metadata on every leg.
   */
  public appendBalancedBatchInState(
    state: PersistedStoreState,
    params: {
      branchId: string;
      contractCode: string;
      channel: PaymentChannel | string;
      legs: readonly DoubleEntryLegInput[];
      actorStaffCode?: string | undefined;
      source?: string | undefined;
      staffNote?: string | undefined;
    },
  ): StoredLedgerEntryRecord[] {
    const positiveLegs = params.legs.filter((l) => l.amount.isPositive());
    if (positiveLegs.length === 0) {
      throw new BadRequestException(
        'Double-entry ledger batch must contain at least one positive leg.',
      );
    }

    if (params.staffNote) {
      assertNoCiphertextEnvelope(params.staffNote, 'staffNote');
    }

    const debitPostingsByAccount = new Map<string, VndMoney>();
    const creditPostingsByAccount = new Map<string, VndMoney>();

    for (const leg of positiveLegs) {
      if (
        !VALID_LEDGER_ACCOUNTS.has(leg.debitAccount) ||
        !VALID_LEDGER_ACCOUNTS.has(leg.creditAccount)
      ) {
        throw new BadRequestException(
          `Invalid Chart of Accounts code (${String(leg.debitAccount)} / ${String(leg.creditAccount)}).`,
        );
      }
      if (leg.debitAccount === leg.creditAccount) {
        throw new BadRequestException(
          `Invalid self-balancing account posting (${leg.debitAccount}).`,
        );
      }
      debitPostingsByAccount.set(
        leg.debitAccount,
        (debitPostingsByAccount.get(leg.debitAccount) ?? VndMoney.ZERO).add(leg.amount),
      );
      creditPostingsByAccount.set(
        leg.creditAccount,
        (creditPostingsByAccount.get(leg.creditAccount) ?? VndMoney.ZERO).add(leg.amount),
      );
    }

    let totalDebit = VndMoney.ZERO;
    for (const amt of debitPostingsByAccount.values()) {
      totalDebit = totalDebit.add(amt);
    }
    let totalCredit = VndMoney.ZERO;
    for (const amt of creditPostingsByAccount.values()) {
      totalCredit = totalCredit.add(amt);
    }

    if (!totalDebit.equals(totalCredit)) {
      throw new BadRequestException('Unbalanced double-entry journal batch.');
    }

    const ctx = getOptionalRequestContext();
    const resolvedActor =
      params.actorStaffCode ??
      (ctx?.actorType === 'STAFF' || ctx?.actorType === 'SYSTEM_WORKER' ? ctx.actorId : undefined);
    const cleanNote = params.staffNote ? sanitizeCleanText(params.staffNote) : '';

    const txSeq = state.counters.nextTxSeq;
    state.counters.nextTxSeq += 1;
    const txCode = `GL-446-${txSeq}`;
    const createdAtIso = this.clock.now().toISOString();
    const accountingDateVn = this.clock.todayVn();

    const appended: StoredLedgerEntryRecord[] = [];
    for (let i = 0; i < positiveLegs.length; i += 1) {
      const leg = positiveLegs[i]!;
      const record: StoredLedgerEntryRecord = {
        id: `LED-446-${txSeq}-${i + 1}`,
        txCode,
        contractCode: sanitizeCleanText(params.contractCode),
        branchId: params.branchId,
        accountingDateVn,
        createdAtIso,
        description: sanitizeCleanText(leg.description),
        debitAccount: leg.debitAccount,
        creditAccount: leg.creditAccount,
        amountVnd: leg.amount.toString(),
        channel: params.channel,
        ...(resolvedActor ? { actorStaffCode: resolvedActor } : {}),
        ...(params.source ? { source: params.source } : {}),
        ...(cleanNote.length > 0 ? { staffNote: cleanNote } : {}),
      };
      state.ledgerEntries.push(record);
      appended.push(record);
    }

    return appended;
  }

  public buildChargeAllocationLegs(params: {
    collectedCharge: VndMoney;
    periodBreakdown: PeriodChargeBreakdown;
    overduePenalty?: VndMoney;
    assetDebitAccount: LedgerAccountCategory;
    contractCode: string;
    channelLabel: string;
  }): DoubleEntryLegInput[] {
    const {
      collectedCharge,
      periodBreakdown,
      overduePenalty = VndMoney.ZERO,
      assetDebitAccount,
      contractCode,
      channelLabel,
    } = params;

    const legs: DoubleEntryLegInput[] = [];

    if (collectedCharge.isPositive()) {
      const wInterest = periodBreakdown.statutoryInterest.toBigInt();
      const wAppraisal = periodBreakdown.appraisalFee.toBigInt();
      const wStorage = periodBreakdown.storageFee.toBigInt();
      const ratios: readonly bigint[] =
        wInterest + wAppraisal + wStorage > 0n
          ? [wInterest, wAppraisal, wStorage]
          : [1n, 0n, 0n];

      const allocated = collectedCharge.allocate(ratios);
      const interestPart = allocated[0] ?? VndMoney.ZERO;
      const appraisalPart = allocated[1] ?? VndMoney.ZERO;
      const storagePart = allocated[2] ?? VndMoney.ZERO;

      if (interestPart.isPositive()) {
        legs.push({
          description: `Thu lãi trong hạn BLDS Đ.468 hợp đồng ${contractCode} (${channelLabel})`,
          debitAccount: assetDebitAccount,
          creditAccount: LedgerAccountCategory.REVENUE_STATUTORY_INTEREST,
          amount: interestPart,
        });
      }
      if (appraisalPart.isPositive()) {
        legs.push({
          description: `Thu phí thẩm định tài sản hợp đồng ${contractCode} (${channelLabel})`,
          debitAccount: assetDebitAccount,
          creditAccount: LedgerAccountCategory.REVENUE_APPRAISAL_FEE,
          amount: appraisalPart,
        });
      }
      if (storagePart.isPositive()) {
        legs.push({
          description: `Thu phí bảo quản niêm phong kho két hợp đồng ${contractCode} (${channelLabel})`,
          debitAccount: assetDebitAccount,
          creditAccount: LedgerAccountCategory.REVENUE_STORAGE_FEE,
          amount: storagePart,
        });
      }
    }

    if (overduePenalty.isPositive()) {
      legs.push({
        description: `Thu phí phạt quá hạn BLDS Đ.468 hợp đồng ${contractCode} (${channelLabel})`,
        debitAccount: assetDebitAccount,
        creditAccount: LedgerAccountCategory.REVENUE_OVERDUE_PENALTY,
        amount: overduePenalty,
      });
    }

    return legs;
  }
}
