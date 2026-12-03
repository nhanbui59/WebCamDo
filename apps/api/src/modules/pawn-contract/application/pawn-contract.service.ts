import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BRAND_446,
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  LeadStatus,
  LedgerAccountCategory,
  PaymentChannel,
  type ContractLookupRequestDto,
  type CreatePawnContractRequestDto,
  type CustomerContractLookupDto,
  type PawnContractDetailDto,
  type PosContractSettlementQuoteDto,
  type PosDashboardSummaryDto,
  type UpdateVaultCustodyRequestDto,
} from '@webcamdo/contracts';
import {
  VndMoney,
  assertValidPolicySnapshot,
  buildVietQrEmvCoPayload,
  calculatePeriodCharges,
  calculateSettlementAccrual,
  computeNextDueDateAfterRenewal,
  diffCalendarDays,
  resolveProductPolicy,
  type ClockProvider,
  type VnLocalDate,
} from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import {
  assertStaffCanAccessBranch,
  getOptionalRequestContext,
  resolveScopedBranchFilter,
} from '../../../common/context/request-context';
import {
  CONTRACT_MUTATION_LOCK,
  type ContractMutationLockPort,
} from '../../../common/lock/contract-lock.port';
import {
  assertNoCiphertextEnvelope,
  sanitizeCleanText,
} from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import type {
  PersistedStoreState,
  StoredPawnContractRecord,
} from '../../../common/store/store.types';
import {
  addCalendarDaysVn,
  extractPhoneLast4,
  maskAssetSummary,
  maskCccd,
  maskVietnameseName,
} from '../../../common/utils/privacy-mask';
import { CollateralVaultService } from '../../collateral-vault';
import { ComplianceAnttService } from '../../compliance-antt';
import { LeadsService } from '../../customer-kyc';
import { BranchesService } from '../../iam-org';
import { LedgerTreasuryService, type DoubleEntryLegInput } from '../../ledger-treasury';
import { LiquidationService } from '../../liquidation';
import { assertValidContractTransition } from '../domain/contract-state-machine';

export const VIETQR_BANK_BIN = '970422';
export const VIETQR_ACCOUNT_NO = '044688889999';
export const VIETQR_ACCOUNT_NAME = 'CTCP TAI CHINH CAM DO 446';
const LEGACY_OPENING_CASH_FLOAT_PER_BRANCH = VndMoney.of('500000000');

const MIN_LOAN_PRINCIPAL_VND = 1_000_000n;
const MAX_LTV_BPS = 8_500n; // Maximum 85.00% Loan-to-Value against appraised collateral value

const CATEGORY_MAX_LOAN_VND: Readonly<Record<string, bigint>> = {
  CAR: 2_000_000_000n,
  MOTORBIKE: 150_000_000n,
  PHONE: 50_000_000n,
  LAPTOP: 80_000_000n,
  CAMERA: 100_000_000n,
  CAR_CAVET: 2_000_000_000n,
  MOTORBIKE_CAVET: 150_000_000n,
  MOTORBIKE_CUSTODY: 150_000_000n,
  PHONE_LAPTOP: 120_000_000n,
  LUXURY_BAG: 500_000_000n,
  LUXURY_WATCH_GOLD: 1_500_000_000n,
};

const VALID_DISBURSEMENT_CHANNELS = new Set<string>(Object.values(DisbursementChannel));
const VALID_CUSTODY_STATES = new Set<string>(Object.values(CollateralCustodyState));
const MAX_DAILY_FAILED_PORTAL_LOOKUPS = 20;
const DAILY_LOOKUP_WINDOW_MS = 24 * 60 * 60_000;
const MAX_FAILED_LOOKUP_MAP_SIZE = 20_000;

/**
 * Online VietQR payment is OFF unless the operator explicitly enables it with a
 * verified company beneficiary account (`VIETQR_PAYMENTS_ENABLED=true` + valid
 * `VIETQR_BANK_BIN` / `VIETQR_ACCOUNT_NO` / `VIETQR_ACCOUNT_NAME`). Showing a QR for
 * an unverified account would route real customer money to the wrong place.
 * Automated tests (NODE_ENV=test) keep the sample beneficiary unless explicitly disabled.
 */
export function resolveVietQrBeneficiary(): {
  bankBin: string;
  accountNo: string;
  accountName: string;
} | null {
  const flag = process.env.VIETQR_PAYMENTS_ENABLED?.trim().toLowerCase();
  const isTest = process.env.NODE_ENV === 'test';
  if (flag === 'false' || (!isTest && flag !== 'true')) {
    return null;
  }
  const fallback = isTest;
  const bankBin = process.env.VIETQR_BANK_BIN?.trim() || (fallback ? VIETQR_BANK_BIN : '');
  const accountNo = (process.env.VIETQR_ACCOUNT_NO?.trim() || (fallback ? VIETQR_ACCOUNT_NO : ''))
    .replace(/[\s.-]+/g, '');
  const accountName = process.env.VIETQR_ACCOUNT_NAME?.trim() || (fallback ? VIETQR_ACCOUNT_NAME : '');
  if (!/^\d{6}$/.test(bankBin) || !/^[0-9A-Za-z]{6,19}$/.test(accountNo) || accountName.length < 3) {
    return null;
  }
  return { bankBin, accountNo, accountName };
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

@Injectable()
export class PawnContractService {
  private readonly failedPortalLookupsByContract = new Map<
    string,
    { timestamps: number[]; expiresAtMs: number }
  >();

  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(BranchesService) private readonly branchesService: BranchesService,
    @Inject(LeadsService) private readonly leadsService: LeadsService,
    @Inject(CollateralVaultService) private readonly vaultService: CollateralVaultService,
    @Inject(LedgerTreasuryService) private readonly ledgerService: LedgerTreasuryService,
    @Inject(ComplianceAnttService) private readonly complianceService: ComplianceAnttService,
    @Inject(LiquidationService) private readonly liquidationService: LiquidationService,
    @Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider,
    @Inject(CONTRACT_MUTATION_LOCK) private readonly lock: ContractMutationLockPort,
  ) {}

  private buildSettlementQuote(record: StoredPawnContractRecord): PosContractSettlementQuoteDto {
    const todayVn = this.clock.todayVn();
    const outstandingPrincipal = VndMoney.of(record.outstandingPrincipalVnd);
    const isClosed =
      record.status === ContractStatus.REDEEMED ||
      record.status === ContractStatus.LIQUIDATED ||
      record.status === ContractStatus.CANCELLED ||
      outstandingPrincipal.isZero();

    if (isClosed) {
      const zeroQuote = {
        billedDays: 0,
        overdueDays: 0,
        statutoryInterestVnd: '0',
        appraisalFeeVnd: '0',
        storageFeeVnd: '0',
        overduePenaltyVnd: '0',
        totalChargeWithPenaltyVnd: '0',
        totalDueVnd: '0',
      };
      return {
        serverTodayVn: todayVn,
        renewalQuote: zeroQuote,
        redemptionQuote: zeroQuote,
      };
    }

    const disbursedDateVn = record.disbursedDateVn as VnLocalDate;
    const renewal = calculateSettlementAccrual({
      outstandingPrincipal,
      disbursedDateVn,
      nextDueDateVn: record.nextDueDateVn as VnLocalDate,
      todayVn,
      policy: record.policySnapshot,
      mode: 'RENEWAL',
    });
    const redemption = calculateSettlementAccrual({
      outstandingPrincipal,
      disbursedDateVn,
      nextDueDateVn: record.nextDueDateVn as VnLocalDate,
      todayVn,
      policy: record.policySnapshot,
      mode: 'REDEMPTION',
    });

    return {
      serverTodayVn: todayVn,
      renewalQuote: {
        billedDays: renewal.billedDays,
        overdueDays: renewal.overdueDays,
        statutoryInterestVnd: renewal.statutoryInterest.toString(),
        appraisalFeeVnd: renewal.appraisalFee.toString(),
        storageFeeVnd: renewal.storageFee.toString(),
        overduePenaltyVnd: renewal.overduePenalty.toString(),
        totalChargeWithPenaltyVnd: renewal.totalChargeWithPenalty.toString(),
        totalDueVnd: renewal.totalChargeWithPenalty.toString(),
      },
      redemptionQuote: {
        billedDays: redemption.billedDays,
        overdueDays: redemption.overdueDays,
        statutoryInterestVnd: redemption.statutoryInterest.toString(),
        appraisalFeeVnd: redemption.appraisalFee.toString(),
        storageFeeVnd: redemption.storageFee.toString(),
        overduePenaltyVnd: redemption.overduePenalty.toString(),
        totalChargeWithPenaltyVnd: redemption.totalChargeWithPenalty.toString(),
        totalDueVnd: outstandingPrincipal.add(redemption.totalChargeWithPenalty).toString(),
      },
    };
  }

  public toDetailDto(record: StoredPawnContractRecord): PawnContractDetailDto {
    return {
      id: record.id,
      contractCode: record.contractCode,
      branchId: record.branchId,
      branchName: record.branchName,
      customerName: record.customerName,
      customerPhone: record.customerPhone,
      customerCccdMasked: record.customerCccdMasked,
      ...(record.customerAddress !== undefined ? { customerAddress: record.customerAddress } : {}),
      productCode: record.productCode,
      principalVnd: record.outstandingPrincipalVnd,
      originalPrincipalVnd: record.originalPrincipalVnd ?? record.principalVnd,
      outstandingPrincipalVnd: record.outstandingPrincipalVnd,
      ...(record.appraisedValueVnd !== undefined
        ? { appraisedValueVnd: record.appraisedValueVnd }
        : {}),
      disbursementChannel: record.disbursementChannel,
      status: record.status,
      custodyState: record.custodyState,
      collateralDescription: record.collateralDescription,
      serialOrChassis: record.serialOrChassis,
      odoOrCondition: record.odoOrCondition,
      sealBarcode: record.sealBarcode,
      vaultBayCode: record.vaultBayCode,
      policySnapshot: record.policySnapshot,
      monthlyInterestVnd: record.monthlyInterestVnd,
      monthlyFeeVnd: record.monthlyFeeVnd,
      disbursedDateVn: record.disbursedDateVn,
      nextDueDateVn: record.nextDueDateVn,
      liquidationLocked: record.liquidationLocked,
      ...(record.sourceLeadId !== undefined ? { sourceLeadId: record.sourceLeadId } : {}),
      settlementQuote: this.buildSettlementQuote(record),
      vietQrPayment: this.buildPrintableVietQr(record),
      createdAtIso: record.createdAtIso,
    };
  }

  private buildPrintableVietQr(
    record: StoredPawnContractRecord,
  ): NonNullable<PawnContractDetailDto['vietQrPayment']> | null {
    const closed =
      record.status === ContractStatus.REDEEMED ||
      record.status === ContractStatus.CANCELLED ||
      record.status === ContractStatus.LIQUIDATED;
    const beneficiary = resolveVietQrBeneficiary();
    if (closed || !beneficiary) {
      return null;
    }
    const transferMemo = `TT ${record.contractCode}`;
    try {
      return {
        bankBin: beneficiary.bankBin,
        accountNo: beneficiary.accountNo,
        accountName: beneficiary.accountName,
        transferMemo,
        staticPayload: buildVietQrEmvCoPayload({
          bankBin: beneficiary.bankBin,
          accountNo: beneficiary.accountNo,
          transferMemo,
        }),
      };
    } catch {
      return null;
    }
  }

  public toCustomerLookupDto(record: StoredPawnContractRecord): CustomerContractLookupDto {
    const outstandingPrincipal = VndMoney.of(record.outstandingPrincipalVnd);
    const isSettledContract =
      record.status === ContractStatus.REDEEMED ||
      record.status === ContractStatus.CANCELLED ||
      record.status === ContractStatus.LIQUIDATED ||
      outstandingPrincipal.isZero();

    const todayVn = this.clock.todayVn();
    const disbursedDateVn = record.disbursedDateVn as VnLocalDate;
    const accrual = isSettledContract
      ? {
          statutoryInterest: VndMoney.ZERO,
          appraisalFee: VndMoney.ZERO,
          storageFee: VndMoney.ZERO,
          overduePenalty: VndMoney.ZERO,
          totalChargeWithPenalty: VndMoney.ZERO,
        }
      : calculateSettlementAccrual({
          outstandingPrincipal,
          disbursedDateVn,
          nextDueDateVn: record.nextDueDateVn as VnLocalDate,
          todayVn,
          policy: record.policySnapshot,
          mode: 'RENEWAL',
        });

    const beneficiary = resolveVietQrBeneficiary();
    const transferMemo = `TT ${record.contractCode}`;
    const totalDueStr = accrual.totalChargeWithPenalty.toString();

    const redemptionTotal = isSettledContract
      ? VndMoney.ZERO
      : outstandingPrincipal.add(
          calculateSettlementAccrual({
            outstandingPrincipal,
            disbursedDateVn,
            nextDueDateVn: record.nextDueDateVn as VnLocalDate,
            todayVn,
            policy: record.policySnapshot,
            mode: 'REDEMPTION',
          }).totalChargeWithPenalty,
        );

    // Generate Napas 247 EMVCo QR string locally — NEVER leak contractCode/amount to third-party img.vietqr.io!
    // Never build a QR for a closed contract or when online payment is disabled.
    let emvCoPayload: string | undefined;
    if (beneficiary && !isSettledContract) {
      try {
        emvCoPayload = buildVietQrEmvCoPayload({
          bankBin: beneficiary.bankBin,
          accountNo: beneficiary.accountNo,
          amountVnd: totalDueStr,
          transferMemo,
        });
      } catch {
        // A misconfigured beneficiary must never break lookups/webhooks.
        emvCoPayload = undefined;
      }
    }
    const vietQrEnabled = Boolean(beneficiary && emvCoPayload);

    return {
      contractCode: record.contractCode,
      branchName: record.branchName,
      maskedCustomerName: maskVietnameseName(record.customerName),
      // Always compute masked summary with updated license-plate & IMEI regexes
      maskedAssetSummary: maskAssetSummary(record.collateralDescription),
      status: record.status,
      outstandingPrincipalVnd: outstandingPrincipal.toString(),
      currentPeriodTotalDueVnd: totalDueStr,
      breakdown: {
        statutoryInterestVnd: accrual.statutoryInterest.toString(),
        appraisalFeeVnd: accrual.appraisalFee.toString(),
        storageFeeVnd: accrual.storageFee.toString(),
        overduePenaltyVnd: accrual.overduePenalty.toString(),
      },
      dueDateVn: record.nextDueDateVn,
      redemptionTotalDueVnd: redemptionTotal.toString(),
      vietQrEnabled,
      vietQrBankBin: vietQrEnabled && beneficiary ? beneficiary.bankBin : '',
      vietQrAccountNo: vietQrEnabled && beneficiary ? beneficiary.accountNo : '',
      vietQrAccountName: vietQrEnabled && beneficiary ? beneficiary.accountName : '',
      vietQrTransferMemo: transferMemo,
      ...(vietQrEnabled && emvCoPayload ? { vietQrDynamicPayload: emvCoPayload } : {}),
      liquidationLocked: record.liquidationLocked,
    };
  }

  public lookupPortalContract(dto: ContractLookupRequestDto): CustomerContractLookupDto {
    const codeNeedle = sanitizeCleanText(dto.contractCode).toUpperCase();
    const last4Needle = extractPhoneLast4(dto.phoneLast4);
    const nowMs = Date.now();
    const cutoff24h = nowMs - DAILY_LOOKUP_WINDOW_MS;

    // Escalating 24-hour failed-lookup cap per contractCode stops slow low-rate brute force
    // across the 10,000 phoneLast4 space while never counting successful customer lookups!
    const existingFailBucket = this.failedPortalLookupsByContract.get(codeNeedle);
    const activeFailTimestamps = existingFailBucket
      ? existingFailBucket.timestamps.filter((t) => t > cutoff24h)
      : [];
    if (activeFailTimestamps.length >= MAX_DAILY_FAILED_PORTAL_LOOKUPS) {
      throw new HttpException(
        `Quá nhiều lần nhập sai thông tin tra cứu cho hợp đồng này trong 24 giờ qua. Vui lòng liên hệ Hotline ${BRAND_446.hotlinePrimary}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const matched = this.store.read((state) =>
      state.contracts.find(
        (c) =>
          c.contractCode.toUpperCase() === codeNeedle &&
          extractPhoneLast4(c.customerPhone) === last4Needle,
      ),
    );

    if (!matched) {
      if (
        !existingFailBucket &&
        this.failedPortalLookupsByContract.size >= MAX_FAILED_LOOKUP_MAP_SIZE
      ) {
        for (const [k, v] of this.failedPortalLookupsByContract) {
          if (v.expiresAtMs <= nowMs) {
            this.failedPortalLookupsByContract.delete(k);
          }
        }
        if (this.failedPortalLookupsByContract.size >= MAX_FAILED_LOOKUP_MAP_SIZE) {
          const oldestKey = this.failedPortalLookupsByContract.keys().next().value;
          if (oldestKey !== undefined) {
            this.failedPortalLookupsByContract.delete(oldestKey);
          }
        }
      }
      activeFailTimestamps.push(nowMs);
      this.failedPortalLookupsByContract.delete(codeNeedle);
      this.failedPortalLookupsByContract.set(codeNeedle, {
        timestamps: activeFailTimestamps,
        expiresAtMs: nowMs + DAILY_LOOKUP_WINDOW_MS,
      });

      throw new NotFoundException(
        'Không tìm thấy hợp đồng khớp với Mã hợp đồng và 4 số cuối điện thoại đăng ký.',
      );
    }

    return this.toCustomerLookupDto(matched);
  }

  public listPosContracts(filters?: {
    branchId?: string;
    status?: string;
    q?: string;
  }): PawnContractDetailDto[] {
    const branchScope = resolveScopedBranchFilter(filters?.branchId, (id) =>
      this.branchesService.resolveBranch(id),
    );

    return this.store.read((state) => {
      const filtered = state.contracts.filter((c) => {
        if (branchScope.mode === 'ALLOWED_SET' && !branchScope.branchIds.has(c.branchId)) {
          return false;
        }
        if (
          filters?.status &&
          filters.status.trim().length > 0 &&
          filters.status.trim().toUpperCase() !== 'ALL'
        ) {
          if (c.status.toUpperCase() !== filters.status.trim().toUpperCase()) {
            return false;
          }
        }
        if (filters?.q && filters.q.trim().length > 0) {
          const kw = filters.q.trim().toLowerCase();
          const haystack =
            `${c.contractCode} ${c.customerName} ${c.customerPhone} ${c.collateralDescription} ${c.sealBarcode}`.toLowerCase();
          if (!haystack.includes(kw)) {
            return false;
          }
        }
        return true;
      });

      return [...filtered]
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
        .map((c) => this.toDetailDto(c));
    });
  }

  public getPosContractByIdOrCode(idOrCode: string): PawnContractDetailDto {
    const needle = idOrCode.trim().toUpperCase();
    const record = this.store.read((state) =>
      state.contracts.find(
        (c) => c.id.toUpperCase() === needle || c.contractCode.toUpperCase() === needle,
      ),
    );
    if (!record) {
      throw new NotFoundException(`Không tìm thấy hợp đồng "${idOrCode}".`);
    }
    assertStaffCanAccessBranch(record.branchId);
    return this.toDetailDto(record);
  }

  public getDashboardSummary(branchId?: string): PosDashboardSummaryDto {
    const todayVn = this.clock.todayVn();
    const branchScope = resolveScopedBranchFilter(branchId, (id) =>
      this.branchesService.resolveBranch(id),
    );

    return this.store.read((state) => {
      const scopedBranches =
        branchScope.mode === 'ALL'
          ? state.branches
          : state.branches.filter((b) => branchScope.branchIds.has(b.id));
      const leads =
        branchScope.mode === 'ALL'
          ? state.leads
          : state.leads.filter((l) => branchScope.branchIds.has(l.branchId));
      const contracts =
        branchScope.mode === 'ALL'
          ? state.contracts
          : state.contracts.filter((c) => branchScope.branchIds.has(c.branchId));
      const ledger =
        branchScope.mode === 'ALL'
          ? state.ledgerEntries
          : state.ledgerEntries.filter((e) => branchScope.branchIds.has(e.branchId));

      const pendingLeadsCount = leads.filter(
        (l) => l.status === LeadStatus.NEW || l.status === LeadStatus.CLAIMED,
      ).length;

      const activeStatuses: readonly ContractStatus[] = [
        ContractStatus.ACTIVE,
        ContractStatus.IN_GRACE_PERIOD,
        ContractStatus.OVERDUE,
        ContractStatus.PENDING_LIQUIDATION,
      ];
      const activeContractsCount = contracts.filter((c) =>
        activeStatuses.includes(c.status),
      ).length;

      const sealedStates: readonly CollateralCustodyState[] = [
        CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
        CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
        CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
        CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
      ];
      const sealedVaultItemsCount = contracts.filter((c) =>
        sealedStates.includes(c.custodyState),
      ).length;

      // Derive cash balance strictly from double-entry ledger `1111_BRANCH_CASH` postings.
      // `openingFloatMigrated` guarantees empty production stores never fabricate legacy 500M branch floats.
      const branchesWithLedgerFloat = new Set(
        ledger
          .filter(
            (e) =>
              e.debitAccount === LedgerAccountCategory.ASSET_BRANCH_CASH &&
              e.creditAccount === LedgerAccountCategory.EQUITY_INTERBRANCH_CLEARING,
          )
          .map((e) => e.branchId),
      );
      const unmigratedBranchCount =
        state.openingFloatMigrated !== true &&
        state.contracts.length > 0 &&
        state.ledgerEntries.length > 0
          ? scopedBranches.filter((b) => !branchesWithLedgerFloat.has(b.id)).length
          : 0;

      let cashVaultBalance = VndMoney.of(
        LEGACY_OPENING_CASH_FLOAT_PER_BRANCH.toBigInt() * BigInt(unmigratedBranchCount),
      );
      let todayDisbursed = VndMoney.ZERO;
      let todayCollectedInterest = VndMoney.ZERO;

      const revenueAccounts: readonly string[] = [
        LedgerAccountCategory.REVENUE_STATUTORY_INTEREST,
        LedgerAccountCategory.REVENUE_APPRAISAL_FEE,
        LedgerAccountCategory.REVENUE_STORAGE_FEE,
        LedgerAccountCategory.REVENUE_OVERDUE_PENALTY,
      ];

      for (const entry of ledger) {
        const amt = VndMoney.of(entry.amountVnd);
        if (entry.debitAccount === LedgerAccountCategory.ASSET_BRANCH_CASH) {
          cashVaultBalance = cashVaultBalance.add(amt);
        }
        if (entry.creditAccount === LedgerAccountCategory.ASSET_BRANCH_CASH) {
          cashVaultBalance = cashVaultBalance.subtract(amt);
        }

        if (entry.accountingDateVn === todayVn) {
          if (entry.debitAccount === LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE) {
            todayDisbursed = todayDisbursed.add(amt);
          }
          if (revenueAccounts.includes(entry.creditAccount)) {
            todayCollectedInterest = todayCollectedInterest.add(amt);
          }
        }
      }

      return {
        pendingLeadsCount,
        activeContractsCount,
        sealedVaultItemsCount,
        cashVaultBalanceVnd: cashVaultBalance.toString(),
        todayDisbursedVnd: todayDisbursed.toString(),
        todayCollectedInterestVnd: todayCollectedInterest.toString(),
      };
    });
  }

  public async createContract(dto: CreatePawnContractRequestDto): Promise<PawnContractDetailDto> {
    assertNoCiphertextEnvelope(dto.customerName, 'customerName');
    assertNoCiphertextEnvelope(dto.customerAddress, 'customerAddress');
    assertNoCiphertextEnvelope(dto.collateralDescription, 'collateralDescription');
    assertNoCiphertextEnvelope(dto.serialOrChassis, 'serialOrChassis');
    assertNoCiphertextEnvelope(dto.odoOrCondition, 'odoOrCondition');
    assertNoCiphertextEnvelope(dto.bankAccountInfo, 'bankAccountInfo');

    let principal: VndMoney;
    try {
      principal = VndMoney.of(dto.principalVnd);
    } catch {
      throw new BadRequestException('principalVnd phải là chuỗi số nguyên VNĐ hợp lệ.');
    }
    if (principal.toBigInt() < MIN_LOAN_PRINCIPAL_VND) {
      throw new BadRequestException('Số tiền giải ngân tối thiểu là 1.000.000 VNĐ.');
    }

    if (!Object.prototype.hasOwnProperty.call(CATEGORY_MAX_LOAN_VND, dto.productCode)) {
      throw new BadRequestException(`Danh mục sản phẩm không hợp lệ: "${dto.productCode}".`);
    }
    const categoryMax = CATEGORY_MAX_LOAN_VND[dto.productCode] ?? 100_000_000n;
    if (principal.toBigInt() > categoryMax) {
      throw new BadRequestException(
        `Số tiền giải ngân vượt quá hạn mức tối đa của danh mục ${dto.productCode} (${categoryMax.toString()} đ).`,
      );
    }

    if (!dto.appraisedValueVnd || dto.appraisedValueVnd.trim().length === 0) {
      throw new BadRequestException(
        'Bắt buộc cung cấp giá trị thẩm định tài sản (appraisedValueVnd) để kiểm soát tỷ lệ LTV.',
      );
    }
    let appraisedValue: VndMoney;
    try {
      appraisedValue = VndMoney.of(dto.appraisedValueVnd);
    } catch {
      throw new BadRequestException('appraisedValueVnd phải là chuỗi số nguyên VNĐ hợp lệ.');
    }
    if (!appraisedValue.isPositive()) {
      throw new BadRequestException('Giá trị thẩm định tài sản phải lớn hơn 0 VNĐ.');
    }
    if (principal.toBigInt() * 10_000n > appraisedValue.toBigInt() * MAX_LTV_BPS) {
      throw new BadRequestException(
        `Số tiền vay (${principal.toString()} đ) vượt quá tỷ lệ cho vay tối đa 85% giá trị thẩm định (${appraisedValue.toString()} đ).`,
      );
    }

    if (!VALID_DISBURSEMENT_CHANNELS.has(dto.disbursementChannel)) {
      throw new BadRequestException(
        `Kênh giải ngân không hợp lệ: "${String(dto.disbursementChannel)}". Chỉ chấp nhận BRANCH_CASH hoặc BANK_TRANSFER.`,
      );
    }

    const cleanPhone = sanitizeCleanText(dto.customerPhone).replace(/\s+/g, '');
    if (!/^0[35789]\d{8}$/.test(cleanPhone)) {
      throw new BadRequestException('Số điện thoại khách hàng phải gồm 10 chữ số di động Việt Nam.');
    }

    const cleanCccd = sanitizeCleanText(dto.customerCccd).replace(/\s+/g, '');
    if (!/^(?:\d{9}|\d{12})$/.test(cleanCccd)) {
      throw new BadRequestException('Số CCCD/CMND khách hàng phải gồm đúng 9 hoặc 12 chữ số.');
    }

    const cleanCustomerName = sanitizeCleanText(dto.customerName);
    const cleanAddress = sanitizeCleanText(dto.customerAddress);
    const cleanCollateral = sanitizeCleanText(dto.collateralDescription);
    const cleanSerial = sanitizeCleanText(dto.serialOrChassis);
    const cleanOdo = sanitizeCleanText(dto.odoOrCondition);

    if (!cleanCustomerName || !cleanAddress || !cleanCollateral || !cleanSerial || !cleanOdo) {
      throw new BadRequestException(
        'Vui lòng điền đầy đủ thông tin KYC khách hàng và mô tả/số khung/tình trạng tài sản.',
      );
    }

    const basePolicy = resolveProductPolicy(dto.productCode);
    assertValidPolicySnapshot(basePolicy);
    const frozenPolicy = { ...basePolicy };

    const period = calculatePeriodCharges(principal, frozenPolicy.cycleDays, frozenPolicy);
    const monthlyFee = period.appraisalFee.add(period.storageFee);
    const branch = this.branchesService.resolveBranch(dto.branchId);
    assertStaffCanAccessBranch(branch.id);

    const disbursementChannel = dto.disbursementChannel;
    // H1 (2026-11-30 review): hash the FULL business payload. Previously name,
    // address, term, bank account, description, odo, seal & bay were excluded, so
    // a retry with a different bank account silently replayed the old contract.
    const payloadHash = sha256Hex(
      JSON.stringify([
        branch.id,
        cleanPhone,
        cleanCccd,
        dto.productCode,
        principal.toString(),
        appraisedValue.toString(),
        disbursementChannel,
        cleanSerial,
        cleanCustomerName,
        cleanAddress,
        cleanCollateral,
        cleanOdo,
        dto.termMonths ?? null,
        sanitizeCleanText(dto.bankAccountInfo ?? ''),
        sanitizeCleanText(dto.sealBarcode ?? ''),
        sanitizeCleanText(dto.vaultBayCode ?? ''),
        sanitizeCleanText(dto.sourceLeadId ?? ''),
      ]),
    );
    const normalizedSerialKey = cleanSerial.replace(/[\s.\-_/]+/g, '').toUpperCase();

    return this.store.transact((state) => {
      const cleanIdempKey = sanitizeCleanText(dto.idempotencyKey);
      if (cleanIdempKey.length > 0) {
        const storedIdemp = state.contractIdempotencyMap[cleanIdempKey];
        if (storedIdemp) {
          const existingId =
            typeof storedIdemp === 'string' ? storedIdemp : storedIdemp.contractId;
          const existing = state.contracts.find((c) => c.id === existingId);
          if (existing) {
            // Enforce branch authorization & payload hash match on idempotency replay!
            assertStaffCanAccessBranch(existing.branchId);
            if (typeof storedIdemp !== 'string' && storedIdemp.payloadHash !== payloadHash) {
              throw new ConflictException(
                'Khóa chống trùng lặp (idempotencyKey) đã được sử dụng cho một hồ sơ hợp đồng khác.',
              );
            }
            return this.toDetailDto(existing);
          }
        }
      }

      const seq = state.counters.nextContractSeq;

      // H1 (2026-11-30 review): the same physical collateral (serial / chassis /
      // IMEI) can never back two open contracts. This blocks double disbursement
      // when a teller retries after a timeout with a rotated idempotency key.
      const OPEN_STATUSES: readonly ContractStatus[] = [
        ContractStatus.DRAFT,
        ContractStatus.PENDING_APPROVAL,
        ContractStatus.APPROVED_AWAITING_DISBURSEMENT,
        ContractStatus.ACTIVE,
        ContractStatus.IN_GRACE_PERIOD,
        ContractStatus.OVERDUE,
        ContractStatus.PENDING_LIQUIDATION,
        ContractStatus.LIQUIDATING,
      ];
      const pledgedElsewhere = state.contracts.find(
        (c) =>
          OPEN_STATUSES.includes(c.status) &&
          c.serialOrChassis.replace(/[\s.\-_/]+/g, '').toUpperCase() === normalizedSerialKey,
      );
      if (pledgedElsewhere) {
        throw new ConflictException(
          `Tài sản có số khung/serial/IMEI này đang được cầm cố tại hợp đồng ${pledgedElsewhere.contractCode}. Vui lòng kiểm tra danh sách hợp đồng trước khi lập lại.`,
        );
      }

      const existingSealsUpper = new Set(
        state.contracts.map((c) => c.sealBarcode.toUpperCase()),
      );
      const sealBarcode = this.vaultService.generateSealBarcode(
        seq,
        dto.sealBarcode,
        existingSealsUpper,
      );

      // Enforce server-side seal barcode uniqueness across all contracts
      const duplicateSeal = state.contracts.find(
        (c) => c.sealBarcode.toUpperCase() === sealBarcode.toUpperCase(),
      );
      if (duplicateSeal) {
        throw new ConflictException(
          `Mã tem niêm phong "${sealBarcode}" đã được gán cho hợp đồng ${duplicateSeal.contractCode}. Vui lòng dùng mã tem mới.`,
        );
      }

      // Optional strict branch cash-drawer sufficiency guard when enabled in production
      if (
        disbursementChannel === DisbursementChannel.BRANCH_CASH &&
        process.env.ENFORCE_STRICT_BRANCH_CASH_BALANCE === 'true'
      ) {
        let branchCashAvailable = 0n;
        for (const entry of state.ledgerEntries) {
          if (entry.branchId !== branch.id) continue;
          const amt = VndMoney.of(entry.amountVnd).toBigInt();
          if (entry.debitAccount === LedgerAccountCategory.ASSET_BRANCH_CASH) {
            branchCashAvailable += amt;
          }
          if (entry.creditAccount === LedgerAccountCategory.ASSET_BRANCH_CASH) {
            branchCashAvailable -= amt;
          }
        }
        if (branchCashAvailable < principal.toBigInt()) {
          throw new ConflictException(
            `Tồn quỹ tiền mặt tại ${branch.name} (${branchCashAvailable.toString()} đ) không đủ để giải ngân tiền mặt (${principal.toString()} đ).`,
          );
        }
      }

      const cleanLeadId = sanitizeCleanText(dto.sourceLeadId);
      if (cleanLeadId.length > 0) {
        // Validate lead branch access & branch match BEFORE mutating contract state
        this.leadsService.markLeadConvertedInState(
          state,
          cleanLeadId,
          `HD-446-${seq}`,
          branch.id,
        );
      }

      state.counters.nextContractSeq += 1;

      const contractCode = `HD-446-${seq}`;
      const contractId = `CTR-446-${seq}`;
      const vaultBayCode = this.vaultService.generateVaultBayCode(
        branch.id,
        dto.productCode,
        seq,
        dto.vaultBayCode,
      );
      const initialCustody = this.vaultService.resolveInitialCustodyState(dto.productCode);
      const todayVn = this.clock.todayVn();
      const nextDueDateVn = addCalendarDaysVn(todayVn, frozenPolicy.cycleDays);
      const nowIso = this.clock.now().toISOString();

      const record: StoredPawnContractRecord = {
        id: contractId,
        contractCode,
        branchId: branch.id,
        branchName: branch.name,
        customerName: cleanCustomerName,
        customerPhone: cleanPhone,
        customerCccdMasked: maskCccd(cleanCccd),
        customerAddress: cleanAddress,
        productCode: dto.productCode,
        principalVnd: principal.toString(),
        originalPrincipalVnd: principal.toString(),
        outstandingPrincipalVnd: principal.toString(),
        appraisedValueVnd: appraisedValue.toString(),
        disbursementChannel,
        status: ContractStatus.ACTIVE,
        custodyState: initialCustody,
        collateralDescription: cleanCollateral,
        maskedAssetSummary: maskAssetSummary(cleanCollateral),
        serialOrChassis: cleanSerial,
        odoOrCondition: cleanOdo,
        sealBarcode,
        vaultBayCode,
        policySnapshot: frozenPolicy,
        monthlyInterestVnd: period.statutoryInterest.toString(),
        monthlyFeeVnd: monthlyFee.toString(),
        disbursedDateVn: todayVn,
        nextDueDateVn,
        liquidationLocked: false,
        ...(cleanLeadId.length > 0 ? { sourceLeadId: cleanLeadId } : {}),
        createdAtIso: nowIso,
      };

      state.contracts.unshift(record);

      if (cleanIdempKey.length > 0) {
        state.contractIdempotencyMap[cleanIdempKey] = {
          contractId,
          payloadHash,
        };
      }

      const creditAccount =
        disbursementChannel === DisbursementChannel.BRANCH_CASH
          ? LedgerAccountCategory.ASSET_BRANCH_CASH
          : LedgerAccountCategory.ASSET_HO_BANK_VIETQR;
      const ledgerChannel =
        disbursementChannel === DisbursementChannel.BRANCH_CASH
          ? PaymentChannel.BRANCH_CASH
          : PaymentChannel.BANK_TRANSFER;

      this.ledgerService.appendBalancedBatchInState(state, {
        branchId: branch.id,
        contractCode,
        channel: ledgerChannel,
        source: 'COUNTER_DISBURSEMENT',
        legs: [
          {
            description: `Giải ngân hợp đồng cầm cố ${contractCode} (${
              disbursementChannel === DisbursementChannel.BRANCH_CASH
                ? 'Tiền mặt tại quầy'
                : 'Chuyển khoản Napas 247'
            })`,
            debitAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
            creditAccount,
            amount: principal,
          },
        ],
      });

      this.complianceService.appendContractRowInState(state, record);

      return this.toDetailDto(record);
    });
  }

  public async settleCounterContract(
    idOrCode: string,
    dto: {
      idempotencyKey?: string | undefined;
      action: 'RENEW_PERIOD' | 'REDEEM_FULL' | 'RENEW_INTEREST' | 'REDEEM_PRINCIPAL';
      paymentChannel: DisbursementChannel;
      amountVnd: string;
      staffNote?: string | undefined;
      expectedNextDueDateVn?: string | undefined;
      allowPrepayExtraCycle?: boolean | undefined;
    },
  ): Promise<PawnContractDetailDto> {
    assertNoCiphertextEnvelope(dto.staffNote, 'staffNote');
    if (!VALID_DISBURSEMENT_CHANNELS.has(dto.paymentChannel)) {
      throw new BadRequestException(
        `Kênh thanh toán không hợp lệ: "${String(dto.paymentChannel)}". Chỉ chấp nhận BRANCH_CASH hoặc BANK_TRANSFER.`,
      );
    }

    const resolvedId = this.resolveInternalContractId(idOrCode);

    return this.lock.withContractLock(`contract:${resolvedId}`, 10_000, async () => {
      return this.store.transact((state) => {
        const contract = this.findContractOrThrow(state, idOrCode);
        assertStaffCanAccessBranch(contract.branchId);

        let settledAmount: VndMoney;
        try {
          settledAmount = VndMoney.of(dto.amountVnd);
        } catch {
          throw new BadRequestException('amountVnd phải là chuỗi số nguyên VNĐ hợp lệ.');
        }
        if (!settledAmount.isPositive()) {
          throw new BadRequestException('Số tiền thanh toán phải lớn hơn 0 VNĐ.');
        }

        const cleanIdempKey = sanitizeCleanText(dto.idempotencyKey);
        const settlePayloadHash = sha256Hex(
          JSON.stringify([
            contract.id,
            dto.action,
            dto.paymentChannel,
            settledAmount.toString(),
          ]),
        );

        // Idempotent counter settlement protection (blocks duplicate RENEW_PERIOD billing on retry!)
        if (cleanIdempKey.length > 0) {
          const cachedSettle = state.counterSettleIdempotencyMap?.[cleanIdempKey];
          if (cachedSettle) {
            if (
              cachedSettle.contractId !== contract.id ||
              cachedSettle.payloadHash !== settlePayloadHash
            ) {
              throw new ConflictException(
                'Khóa chống trùng lặp tất toán (idempotencyKey) đã được sử dụng cho giao dịch khác.',
              );
            }
            return this.toDetailDto(contract);
          }
        }

        const isRedeem =
          dto.action === 'REDEEM_FULL' || dto.action === 'REDEEM_PRINCIPAL';
        const isRenew =
          dto.action === 'RENEW_PERIOD' || dto.action === 'RENEW_INTEREST';

        // H2 (2026-11-30 review): optimistic concurrency — if the teller's quote was
        // built on a different due date (another renewal / VietQR webhook landed /
        // stale list), refuse instead of billing the customer twice.
        const expectedDue = dto.expectedNextDueDateVn?.trim();
        if (expectedDue && expectedDue !== contract.nextDueDateVn) {
          throw new ConflictException(
            `Hợp đồng ${contract.contractCode} vừa được cập nhật (kỳ hạn hiện tại ${contract.nextDueDateVn}). Vui lòng tải lại báo giá trước khi thu tiền.`,
          );
        }

        if (!isRedeem && !isRenew) {
          throw new BadRequestException(
            `Hành động tất toán không hợp lệ: "${String(dto.action)}".`,
          );
        }

        const assetDebitAccount =
          dto.paymentChannel === DisbursementChannel.BRANCH_CASH
            ? LedgerAccountCategory.ASSET_BRANCH_CASH
            : LedgerAccountCategory.ASSET_HO_BANK_VIETQR;
        const ledgerChannel =
          dto.paymentChannel === DisbursementChannel.BRANCH_CASH
            ? PaymentChannel.BRANCH_CASH
            : PaymentChannel.BANK_TRANSFER;
        const channelLabel =
          dto.paymentChannel === DisbursementChannel.BRANCH_CASH ? 'Quầy PGD' : 'Chuyển khoản';

        const outstandingPrincipal = VndMoney.of(contract.outstandingPrincipalVnd);
        const todayVn = this.clock.todayVn();
        const disbursedDateVn = contract.disbursedDateVn as VnLocalDate;
        const cleanStaffNote = dto.staffNote ? sanitizeCleanText(dto.staffNote) : '';

        // Validate contract lifecycle transition FIRST so REDEEMED/LIQUIDATED/CANCELLED contracts return 409 Conflict!
        const targetNextStatus = isRenew ? ContractStatus.ACTIVE : ContractStatus.REDEEMED;
        try {
          assertValidContractTransition(
            contract.status,
            targetNextStatus,
            contract.custodyState,
          );
        } catch (err) {
          throw new ConflictException(err instanceof Error ? err.message : String(err));
        }

        const redeemAccrualForCap = calculateSettlementAccrual({
          outstandingPrincipal,
          disbursedDateVn,
          nextDueDateVn: contract.nextDueDateVn as VnLocalDate,
          todayVn,
          policy: contract.policySnapshot,
          mode: 'REDEMPTION',
        });
        const maxAllowedCounterPayment = outstandingPrincipal
          .add(redeemAccrualForCap.totalChargeWithPenalty)
          .toBigInt() * 2n;

        // Cap excessive overpayment at 200% of full payoff obligation
        if (settledAmount.toBigInt() > maxAllowedCounterPayment) {
          throw new BadRequestException(
            `Số tiền thu tại quầy (${settledAmount.toString()} đ) vượt quá 200% tổng nghĩa vụ tất toán; vui lòng kiểm tra lại mệnh giá nhập.`,
          );
        }

        if (isRenew) {
          const renewalAccrual = calculateSettlementAccrual({
            outstandingPrincipal,
            disbursedDateVn,
            nextDueDateVn: contract.nextDueDateVn as VnLocalDate,
            todayVn,
            policy: contract.policySnapshot,
            mode: 'RENEWAL',
          });

          if (settledAmount.toBigInt() < renewalAccrual.totalChargeWithPenalty.toBigInt()) {
            throw new BadRequestException(
              `Số tiền đóng lãi gia hạn (${settledAmount.toString()} đ) nhỏ hơn tổng lãi & phí đến hạn (${renewalAccrual.totalChargeWithPenalty.toString()} đ).`,
            );
          }

          // Prevent accidental multi-cycle prepayment at counter unless explicitly confirmed
          const daysUntilDue = diffCalendarDays(todayVn, contract.nextDueDateVn as VnLocalDate);
          if (
            daysUntilDue > contract.policySnapshot.cycleDays &&
            dto.allowPrepayExtraCycle !== true
          ) {
            throw new ConflictException(
              `Hợp đồng ${contract.contractCode} đã được đóng trước phí gia hạn đến ngày ${contract.nextDueDateVn} (còn ${daysUntilDue} ngày). Để thu trước thêm kỳ mới, cần xác nhận allowPrepayExtraCycle.`,
            );
          }

          const chargeLegs = this.ledgerService.buildChargeAllocationLegs({
            collectedCharge: renewalAccrual.totalCharge,
            periodBreakdown: renewalAccrual,
            overduePenalty: renewalAccrual.overduePenalty,
            assetDebitAccount,
            contractCode: contract.contractCode,
            channelLabel,
          });

          const overpayment = settledAmount.subtract(renewalAccrual.totalChargeWithPenalty);
          if (overpayment.isPositive()) {
            chargeLegs.push({
              description: `Tiền thừa đóng phí gia hạn chờ hoàn trả khách hàng hợp đồng ${contract.contractCode}`,
              debitAccount: assetDebitAccount,
              creditAccount: LedgerAccountCategory.LIABILITY_CUSTOMER_OVERPAYMENT,
              amount: overpayment,
            });
          }

          this.ledgerService.appendBalancedBatchInState(state, {
            branchId: contract.branchId,
            contractCode: contract.contractCode,
            channel: ledgerChannel,
            source: 'COUNTER_RENEWAL',
            ...(cleanStaffNote ? { staffNote: cleanStaffNote } : {}),
            legs: chargeLegs,
          });

          contract.status = ContractStatus.ACTIVE;
          contract.nextDueDateVn = computeNextDueDateAfterRenewal({
            currentNextDueDateVn: contract.nextDueDateVn as VnLocalDate,
            todayVn,
            policy: contract.policySnapshot,
          });
          contract.liquidationLocked = true;
          this.liquidationService.lockItemsByContractCodeInState(state, contract.contractCode);
          this.complianceService.syncContractStatusInState(
            state,
            contract.contractCode,
            ContractStatus.ACTIVE,
          );

          const result = this.toDetailDto(contract);
          if (cleanIdempKey.length > 0) {
            state.counterSettleIdempotencyMap = {
              ...(state.counterSettleIdempotencyMap ?? {}),
              [cleanIdempKey]: {
                contractId: contract.id,
                payloadHash: settlePayloadHash,
              },
            };
          }
          return result;
        }

        // Full Redemption at Counter (`REDEEM_FULL` / `REDEEM_PRINCIPAL`)
        try {
          assertValidContractTransition(
            contract.status,
            ContractStatus.REDEEMED,
            contract.custodyState,
          );
        } catch (err) {
          throw new ConflictException(err instanceof Error ? err.message : String(err));
        }

        const redeemAccrual = redeemAccrualForCap;
        const minimumRedeemTotal = outstandingPrincipal.add(redeemAccrual.totalChargeWithPenalty);

        if (settledAmount.toBigInt() < minimumRedeemTotal.toBigInt()) {
          throw new BadRequestException(
            `Số tiền tất toán chuộc tài sản (${settledAmount.toString()} đ) nhỏ hơn tổng dư nợ gốc và lãi/phí phát sinh (${minimumRedeemTotal.toString()} đ).`,
          );
        }

        const legs: DoubleEntryLegInput[] = [
          {
            description: `Tất toán thu hồi nợ gốc hợp đồng ${contract.contractCode} (${channelLabel})`,
            debitAccount: assetDebitAccount,
            creditAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
            amount: outstandingPrincipal,
          },
          ...this.ledgerService.buildChargeAllocationLegs({
            collectedCharge: redeemAccrual.totalCharge,
            periodBreakdown: redeemAccrual,
            overduePenalty: redeemAccrual.overduePenalty,
            assetDebitAccount,
            contractCode: contract.contractCode,
            channelLabel,
          }),
        ];

        const overpayment = settledAmount.subtract(minimumRedeemTotal);
        if (overpayment.isPositive()) {
          legs.push({
            description: `Tiền thừa chờ hoàn trả khách hàng hợp đồng ${contract.contractCode}`,
            debitAccount: assetDebitAccount,
            creditAccount: LedgerAccountCategory.LIABILITY_CUSTOMER_OVERPAYMENT,
            amount: overpayment,
          });
        }

        this.ledgerService.appendBalancedBatchInState(state, {
          branchId: contract.branchId,
          contractCode: contract.contractCode,
          channel: ledgerChannel,
          source: 'COUNTER_REDEMPTION',
          ...(cleanStaffNote ? { staffNote: cleanStaffNote } : {}),
          legs,
        });

        const ctx = getOptionalRequestContext();
        contract.outstandingPrincipalVnd = '0';
        contract.status = ContractStatus.REDEEMED;
        contract.custodyState = CollateralCustodyState.RELEASED_TO_CUSTOMER;
        contract.releasedAtIso = this.clock.now().toISOString();
        if (ctx?.actorId) {
          contract.releasedByStaffCode = ctx.actorId;
        }
        contract.liquidationLocked = true;
        this.liquidationService.lockItemsByContractCodeInState(state, contract.contractCode);
        this.complianceService.syncContractStatusInState(
          state,
          contract.contractCode,
          ContractStatus.REDEEMED,
        );

        const result = this.toDetailDto(contract);
        if (cleanIdempKey.length > 0) {
          state.counterSettleIdempotencyMap = {
            ...(state.counterSettleIdempotencyMap ?? {}),
            [cleanIdempKey]: {
              contractId: contract.id,
              payloadHash: settlePayloadHash,
            },
          };
        }
        return result;
      });
    });
  }

  public async updateVaultCustody(
    idOrCode: string,
    dto: UpdateVaultCustodyRequestDto,
  ): Promise<PawnContractDetailDto> {
    if (!VALID_CUSTODY_STATES.has(dto.custodyState)) {
      throw new BadRequestException(
        `Trạng thái lưu kho không hợp lệ: "${String(dto.custodyState)}".`,
      );
    }

    const resolvedId = this.resolveInternalContractId(idOrCode);

    return this.lock.withContractLock(`contract:${resolvedId}`, 5_000, async () => {
      return this.store.transact((state) => {
        const contract = this.findContractOrThrow(state, idOrCode);
        assertStaffCanAccessBranch(contract.branchId);

        // Validate physical custody state-machine transition (including post-redemption vault handover!)
        this.vaultService.assertValidCustodyTransition({
          currentCustody: contract.custodyState,
          nextCustody: dto.custodyState,
          contractStatus: contract.status,
          productCode: contract.productCode,
        });

        if (dto.sealBarcode && dto.sealBarcode.trim().length > 0) {
          const nextSeal = this.vaultService.generateSealBarcode(0, dto.sealBarcode);
          // Prevent re-tagging onto another contract's active seal barcode
          const duplicateSeal = state.contracts.find(
            (c) =>
              c.id !== contract.id &&
              c.sealBarcode.toUpperCase() === nextSeal.toUpperCase(),
          );
          if (duplicateSeal) {
            throw new ConflictException(
              `Mã tem niêm phong "${nextSeal}" đã thuộc về hợp đồng ${duplicateSeal.contractCode}.`,
            );
          }

          contract.sealBarcode = nextSeal;
          const anttIdx = state.anttRows.findIndex(
            (r) => r.contractCode === contract.contractCode,
          );
          if (anttIdx !== -1) {
            state.anttRows[anttIdx] = {
              ...state.anttRows[anttIdx]!,
              sealBarcode: contract.sealBarcode,
            };
          }
        }

        if (dto.vaultBayCode && dto.vaultBayCode.trim().length > 0) {
          contract.vaultBayCode = this.vaultService.generateVaultBayCode(
            contract.branchId,
            contract.productCode,
            0,
            dto.vaultBayCode,
          );
        }

        contract.custodyState = dto.custodyState;
        if (dto.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER) {
          const ctx = getOptionalRequestContext();
          contract.releasedAtIso = this.clock.now().toISOString();
          if (ctx?.actorId) {
            contract.releasedByStaffCode = ctx.actorId;
          }
        }

        return this.toDetailDto(contract);
      });
    });
  }

  public resolveInternalContractId(idOrCode: string): string {
    const needle = idOrCode.trim().toUpperCase();
    const record = this.store.read((state) =>
      state.contracts.find(
        (c) => c.id.toUpperCase() === needle || c.contractCode.toUpperCase() === needle,
      ),
    );
    if (!record) {
      throw new NotFoundException(`Không tìm thấy hợp đồng "${idOrCode}".`);
    }
    return record.id;
  }

  public findContractOrThrow(
    state: PersistedStoreState,
    idOrCode: string,
  ): StoredPawnContractRecord {
    const needle = idOrCode.trim().toUpperCase();
    const found = state.contracts.find(
      (c) => c.id.toUpperCase() === needle || c.contractCode.toUpperCase() === needle,
    );
    if (!found) {
      throw new NotFoundException(`Không tìm thấy hợp đồng "${idOrCode}".`);
    }
    return found;
  }
}
