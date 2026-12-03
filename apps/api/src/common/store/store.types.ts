import type {
  AnttDk13RowDto,
  BranchLocationDto,
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  LeadRecordDto,
  LedgerEntryDto,
  LiquidationItemDto,
  PawnContractDetailDto,
  SimulateVietQrSettlementResponseDto,
  ValuationModelItemDto,
  VietQrSuspenseAckResponseDto,
  VndString,
} from '@webcamdo/contracts';
import type { ContractPolicySnapshot } from '@webcamdo/financial-engine';

export interface StoredPawnContractRecord {
  id: string;
  contractCode: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerCccdMasked: string;
  customerAddress?: string;
  productCode: string;
  principalVnd: VndString;
  originalPrincipalVnd?: VndString;
  outstandingPrincipalVnd: VndString;
  appraisedValueVnd?: VndString;
  disbursementChannel: DisbursementChannel;
  status: ContractStatus;
  custodyState: CollateralCustodyState;
  collateralDescription: string;
  maskedAssetSummary: string;
  serialOrChassis: string;
  odoOrCondition: string;
  sealBarcode: string;
  vaultBayCode: string;
  policySnapshot: ContractPolicySnapshot;
  monthlyInterestVnd: VndString;
  monthlyFeeVnd: VndString;
  disbursedDateVn: string;
  nextDueDateVn: string;
  liquidationLocked: boolean;
  sourceLeadId?: string;
  releasedByStaffCode?: string;
  releasedAtIso?: string;
  createdAtIso: string;
}

export interface StoredLedgerEntryRecord extends LedgerEntryDto {
  readonly branchId: string;
  readonly accountingDateVn: string;
}

export interface StoredAnttRowRecord extends AnttDk13RowDto {
  readonly branchId: string;
}

export interface StoredLiquidationItemRecord extends LiquidationItemDto {
  readonly reservedByPhoneBlindIndex?: string | undefined;
  readonly soldPriceVnd?: VndString | undefined;
  readonly soldAtIso?: string | undefined;
  readonly soldByStaffCode?: string | undefined;
  readonly buyerName?: string | undefined;
  readonly buyerPhone?: string | undefined;
  readonly buyerPhoneBlindIndex?: string | undefined;
}

export interface StoreSequenceCounters {
  nextLeadSeq: number;
  nextContractSeq: number;
  nextTxSeq: number;
  nextReceiptSeq: number;
}

export interface StoredContractIdempotencyEntry {
  readonly contractId: string;
  readonly payloadHash: string;
}

export interface StoredCounterSettleIdempotencyEntry {
  readonly contractId: string;
  readonly payloadHash: string;
}

export interface PersistedStoreState {
  schemaVersion: number;
  revision?: number;
  openingFloatMigrated?: boolean;
  updatedAtIso: string;
  counters: StoreSequenceCounters;
  branches: BranchLocationDto[];
  valuationModels: ValuationModelItemDto[];
  leads: LeadRecordDto[];
  contracts: StoredPawnContractRecord[];
  liquidationItems: StoredLiquidationItemRecord[];
  ledgerEntries: StoredLedgerEntryRecord[];
  anttRows: StoredAnttRowRecord[];
  vietQrReceipts: Record<string, SimulateVietQrSettlementResponseDto>;
  vietQrSuspenseRecords?: Record<string, VietQrSuspenseAckResponseDto>;
  contractIdempotencyMap: Record<string, string | StoredContractIdempotencyEntry>;
  counterSettleIdempotencyMap?: Record<string, StoredCounterSettleIdempotencyEntry>;
  liquidationDailyPhoneHolds?: Record<string, number>;
  staffPasswordHashes?: Record<string, string>;
  staffTokenVersions?: Record<string, number>;
  revokedJtis?: Record<string, number>;
}
