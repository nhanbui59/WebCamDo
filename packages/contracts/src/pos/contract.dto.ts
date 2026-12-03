import type { ContractPolicySnapshot } from '@webcamdo/financial-engine';
import type {
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  LedgerAccountCategory,
  PaymentChannel,
  StaffRole,
  VndString,
} from '../enums/domain-enums';
import type { AssetCategoryCode } from '../portal/valuation.dto';

export interface CreatePawnContractRequestDto {
  readonly idempotencyKey?: string | undefined;
  readonly sourceLeadId?: string | undefined;
  readonly branchId: string;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly customerCccd: string;
  readonly customerAddress: string;
  readonly productCode: AssetCategoryCode | string;
  readonly principalVnd: VndString;
  readonly termMonths?: number | undefined;
  readonly disbursementChannel: DisbursementChannel;
  readonly bankAccountInfo?: string | undefined;
  readonly collateralDescription: string;
  readonly serialOrChassis: string;
  readonly odoOrCondition: string;
  readonly appraisedValueVnd?: VndString | undefined;
  readonly sealBarcode?: string | undefined;
  readonly vaultBayCode?: string | undefined;
  readonly photoUrls?: readonly string[] | undefined;
}

export interface PosSettlementAccrualQuoteDto {
  readonly billedDays: number;
  readonly overdueDays: number;
  readonly statutoryInterestVnd: VndString;
  readonly appraisalFeeVnd: VndString;
  readonly storageFeeVnd: VndString;
  readonly overduePenaltyVnd: VndString;
  readonly totalChargeWithPenaltyVnd: VndString;
  readonly totalDueVnd: VndString;
}

export interface PosContractSettlementQuoteDto {
  readonly serverTodayVn: string;
  readonly renewalQuote: PosSettlementAccrualQuoteDto;
  readonly redemptionQuote: PosSettlementAccrualQuoteDto;
}

export interface PawnContractDetailDto {
  readonly id: string;
  readonly contractCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly customerCccdMasked: string;
  readonly customerAddress?: string | undefined;
  readonly productCode: string;
  readonly principalVnd: VndString;
  readonly originalPrincipalVnd?: VndString | undefined;
  readonly outstandingPrincipalVnd?: VndString | undefined;
  readonly appraisedValueVnd?: VndString | undefined;
  readonly disbursementChannel: DisbursementChannel;
  readonly status: ContractStatus;
  readonly custodyState: CollateralCustodyState;
  readonly collateralDescription: string;
  readonly serialOrChassis: string;
  readonly odoOrCondition: string;
  readonly sealBarcode: string;
  readonly vaultBayCode: string;
  readonly policySnapshot: ContractPolicySnapshot;
  readonly monthlyInterestVnd: VndString;
  readonly monthlyFeeVnd: VndString;
  readonly disbursedDateVn?: string | undefined;
  readonly nextDueDateVn: string;
  readonly liquidationLocked: boolean;
  readonly sourceLeadId?: string | undefined;
  readonly settlementQuote?: PosContractSettlementQuoteDto | undefined;
  /**
   * Server-configured VietQR payment instructions for printed contracts/receipts.
   * `null` when online payment is disabled or the contract is closed — the UI must
   * then hide every QR/account block. The QR is STATIC (memo only, no fixed amount)
   * so a printed sheet never encodes a stale amount.
   */
  readonly vietQrPayment?: {
    readonly bankBin: string;
    readonly accountNo: string;
    readonly accountName: string;
    readonly transferMemo: string;
    readonly staticPayload: string;
  } | null;
  readonly createdAtIso: string;
}

export interface PawnContractSummaryDto {
  readonly contractId: string;
  readonly contractCode: string;
  readonly branchId: string;
  readonly status: ContractStatus;
  readonly custodyState: CollateralCustodyState;
  readonly outstandingPrincipalVnd: VndString;
  readonly nextDueDateVn: string;
}

export interface LedgerEntryDto {
  readonly id: string;
  readonly txCode: string;
  readonly contractCode: string;
  readonly createdAtIso: string;
  readonly description: string;
  readonly debitAccount: LedgerAccountCategory | string;
  readonly creditAccount: LedgerAccountCategory | string;
  readonly amountVnd: VndString;
  readonly channel: PaymentChannel | string;
  readonly actorStaffCode?: string | undefined;
  readonly source?: string | undefined;
  readonly staffNote?: string | undefined;
}

/**
 * Decree 96/2016/NĐ-CP & 56/2023/NĐ-CP Security & Order Book (Sổ quản lý ANTT ĐK13)
 */
export interface AnttDk13RowDto {
  readonly stt: number;
  readonly contractCode: string;
  readonly dateVn: string;
  readonly customerFullName: string;
  readonly cccdMasked: string;
  readonly address: string;
  readonly collateralSummary: string;
  readonly sealBarcode: string;
  readonly principalVnd: VndString;
  readonly status: ContractStatus;
}

export interface PosDashboardSummaryDto {
  readonly pendingLeadsCount: number;
  readonly activeContractsCount: number;
  readonly sealedVaultItemsCount: number;
  readonly cashVaultBalanceVnd: VndString;
  readonly todayDisbursedVnd: VndString;
  readonly todayCollectedInterestVnd: VndString;
}

export interface UpdateVaultCustodyRequestDto {
  readonly custodyState: CollateralCustodyState;
  readonly sealBarcode?: string | undefined;
  readonly vaultBayCode?: string | undefined;
}

export interface CounterSettlementRequestDto {
  readonly idempotencyKey?: string | undefined;
  readonly action: 'RENEW_PERIOD' | 'REDEEM_FULL';
  readonly paymentChannel: DisbursementChannel;
  readonly amountVnd: VndString;
  readonly staffNote?: string | undefined;
  /**
   * Optimistic-concurrency token: the `nextDueDateVn` the teller saw when the
   * quote was produced. The API rejects with 409 if the contract moved since
   * (another renewal, a VietQR webhook, or a stale list), preventing double billing.
   */
  readonly expectedNextDueDateVn?: string | undefined;
  /**
   * Explicit operator override permitting a counter renewal when the contract is
   * already prepaid more than one full cycle ahead (`daysUntilDue > cycleDays`).
   */
  readonly allowPrepayExtraCycle?: boolean | undefined;
}

export interface StaffLoginRequestDto {
  readonly staffCode: string;
  readonly password: string;
}

export interface AuthenticatedStaffProfileDto {
  readonly id: string;
  readonly staffCode: string;
  readonly fullName: string;
  readonly role: StaffRole;
  readonly homeBranchId: string;
  readonly accessibleBranchIds: readonly string[];
  readonly mustChangePassword?: boolean | undefined;
}

export interface StaffLoginResponseDto {
  readonly accessToken: string;
  readonly expiresAtIso: string;
  readonly staff: AuthenticatedStaffProfileDto;
  readonly mustChangePassword?: boolean | undefined;
}
