import type { ContractStatus, VndString } from '../enums/domain-enums';

export interface ContractLookupRequestDto {
  readonly contractCode: string;
  readonly phoneLast4: string;
}

export interface CustomerContractChargeBreakdownDto {
  readonly statutoryInterestVnd: VndString;
  readonly appraisalFeeVnd: VndString;
  readonly storageFeeVnd: VndString;
  readonly overduePenaltyVnd: VndString;
}

/**
 * Privacy-masked public lookup payload for Cầm Đồ Thảo Ty Customer Portal.
 * Never exposes full customer identity, CCCD, phone, or detailed item serials publicly.
 */
export interface CustomerContractLookupDto {
  readonly contractCode: string;
  readonly branchName: string;
  readonly maskedCustomerName: string;
  readonly maskedAssetSummary: string;
  readonly status: ContractStatus;
  readonly outstandingPrincipalVnd: VndString;
  readonly currentPeriodTotalDueVnd: VndString;
  readonly breakdown: CustomerContractChargeBreakdownDto;
  readonly dueDateVn: string;
  /**
   * Total amount to fully redeem (close) the contract TODAY, server-computed in
   * REDEMPTION mode (principal + accrued charges incl. overdue). Customers who want
   * to pay off must see this number, not principal + renewal charges.
   */
  readonly redemptionTotalDueVnd: VndString;
  /**
   * Whether online VietQR payment is enabled (server env `VIETQR_PAYMENTS_ENABLED=true`
   * AND a beneficiary account is configured). When false, all `vietQr*` strings are
   * empty and UIs MUST NOT render a QR code or account number.
   */
  readonly vietQrEnabled: boolean;
  readonly vietQrBankBin: string;
  readonly vietQrAccountNo: string;
  readonly vietQrAccountName: string;
  readonly vietQrTransferMemo: string;
  readonly vietQrDynamicPayload?: string | undefined;
  readonly liquidationLocked: boolean;
}

export interface SimulateVietQrSettlementRequestDto {
  readonly contractCode: string;
  readonly amountVnd: VndString;
  readonly transferMemo: string;
  readonly bankTxnId?: string | undefined;
}

export interface SimulateVietQrSettlementResponseDto {
  readonly settled: boolean;
  readonly settlementType: 'RENEWAL_INTEREST' | 'PARTIAL_PRINCIPAL' | 'FULL_REDEMPTION';
  readonly receiptCode: string;
  readonly settledAmountVnd: VndString;
  readonly newStatus: ContractStatus;
  readonly newDueDateVn: string;
  readonly liquidationLocked: boolean;
  readonly customerOverpaymentCreditedVnd?: VndString | undefined;
  readonly source?: 'BANK_WEBHOOK' | 'POS_SIMULATE' | undefined;
  readonly actorStaffCode?: string | undefined;
  readonly updatedContract: CustomerContractLookupDto;
}

export interface VietQrSuspenseAckResponseDto {
  readonly settled: false;
  readonly suspenseRecorded: true;
  readonly suspenseReason: string;
  readonly receiptCode: string;
  readonly settledAmountVnd: VndString;
  readonly bankTxnId: string;
  readonly contractCode: string;
  readonly source: 'BANK_WEBHOOK' | 'POS_SIMULATE';
}
