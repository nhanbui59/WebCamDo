/**
 * Serialized integer Vietnamese Dong string over JSON DTOs (e.g., "30000000").
 * Prevents JSON.stringify BigInt crashes and eliminates IEEE-754 floating-point drift.
 */
export type VndString = string;

/**
 * Canonical Pawn Contract Lifecycle States (State Machine)
 */
export const ContractStatus = {
  DRAFT: 'DRAFT',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED_AWAITING_DISBURSEMENT: 'APPROVED_AWAITING_DISBURSEMENT',
  ACTIVE: 'ACTIVE',
  IN_GRACE_PERIOD: 'IN_GRACE_PERIOD',
  OVERDUE: 'OVERDUE',
  PENDING_LIQUIDATION: 'PENDING_LIQUIDATION',
  LIQUIDATING: 'LIQUIDATING',
  LIQUIDATED: 'LIQUIDATED',
  REDEEMED: 'REDEEMED',
  CANCELLED: 'CANCELLED',
} as const;
export type ContractStatus = (typeof ContractStatus)[keyof typeof ContractStatus];

/**
 * Physical Custody States of Sealed Collateral
 */
export const CollateralCustodyState = {
  REGISTERED: 'REGISTERED',
  SEALED_AT_BRANCH_VAULT: 'SEALED_AT_BRANCH_VAULT',
  BORROWED_BY_CUSTOMER_CAVET: 'BORROWED_BY_CUSTOMER_CAVET',
  IN_TRANSIT_TO_CENTRAL: 'IN_TRANSIT_TO_CENTRAL',
  STORED_AT_CENTRAL_VAULT: 'STORED_AT_CENTRAL_VAULT',
  IN_TRANSIT_TO_BRANCH: 'IN_TRANSIT_TO_BRANCH',
  RELEASED_TO_CUSTOMER: 'RELEASED_TO_CUSTOMER',
  TRANSFERRED_TO_LIQUIDATION: 'TRANSFERRED_TO_LIQUIDATION',
} as const;
export type CollateralCustodyState =
  (typeof CollateralCustodyState)[keyof typeof CollateralCustodyState];

/**
 * Multi-Branch Staff Organizational Roles
 */
export const StaffRole = {
  TELLER: 'TELLER',
  APPRAISER: 'APPRAISER',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  CENTRAL_VAULT_KEEPER: 'CENTRAL_VAULT_KEEPER',
  COLLECTION_OFFICER: 'COLLECTION_OFFICER',
  HO_ACCOUNTANT: 'HO_ACCOUNTANT',
  REGIONAL_DIRECTOR: 'REGIONAL_DIRECTOR',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;
export type StaffRole = (typeof StaffRole)[keyof typeof StaffRole];

/**
 * Core General Ledger Account Categories (Double-Entry Chart of Accounts)
 */
export const LedgerAccountCategory = {
  ASSET_BRANCH_CASH: '1111_BRANCH_CASH',
  ASSET_HO_BANK_VIETQR: '1121_HO_BANK_VIETQR',
  ASSET_PRINCIPAL_RECEIVABLE: '1311_PRINCIPAL_RECEIVABLE',
  EQUITY_INTERBRANCH_CLEARING: '1361_INTERBRANCH_CLEARING',
  LIABILITY_CUSTOMER_OVERPAYMENT: '3388_CUSTOMER_OVERPAYMENT',
  REVENUE_STATUTORY_INTEREST: '5151_STATUTORY_INTEREST',
  REVENUE_APPRAISAL_FEE: '5113_APPRAISAL_FEE',
  REVENUE_STORAGE_FEE: '5114_STORAGE_FEE',
  REVENUE_OVERDUE_PENALTY: '7111_OVERDUE_PENALTY',
  REVENUE_LIQUIDATION_SALE: '7112_LIQUIDATION_PROCEEDS',
} as const;
export type LedgerAccountCategory =
  (typeof LedgerAccountCategory)[keyof typeof LedgerAccountCategory];

/**
 * Disbursement & Settlement Channels
 */
export const DisbursementChannel = {
  BRANCH_CASH: 'BRANCH_CASH',
  BANK_TRANSFER: 'BANK_TRANSFER',
} as const;
export type DisbursementChannel =
  (typeof DisbursementChannel)[keyof typeof DisbursementChannel];

export const PaymentChannel = {
  BRANCH_CASH: 'BRANCH_CASH',
  VIETQR_TRANSFER: 'VIETQR_TRANSFER',
  BANK_TRANSFER: 'BANK_TRANSFER',
} as const;
export type PaymentChannel = (typeof PaymentChannel)[keyof typeof PaymentChannel];
