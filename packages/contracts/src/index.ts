export {
  ContractStatus,
  CollateralCustodyState,
  StaffRole,
  LedgerAccountCategory,
  DisbursementChannel,
  PaymentChannel,
  type VndString,
} from './enums/domain-enums';

export {
  BRAND_446,
  type Brand446Config,
  type Brand446Palette,
} from './brand/brand-constants';

export {
  AssetCategoryCode,
  ValuationBrandCode,
  CANONICAL_ASSET_CATEGORIES,
  LEGACY_ASSET_CATEGORIES,
  ASSET_CATEGORY_ALIASES,
  normalizeAssetCategory,
  isCanonicalAssetCategory,
  type CanonicalAssetCategoryCode,
  type LegacyAssetCategoryCode,
  type AnyAssetCategoryCode,
  type ValuationModelItemDto,
  type CalculateQuoteRequestDto,
  type CalculateQuoteResponseDto,
} from './portal/valuation.dto';

export {
  AppraisalMode,
  LeadStatus,
  type CreateLeadRequestDto,
  type LeadRecordDto,
  type ClaimLeadRequestDto,
} from './portal/lead.dto';

export {
  BranchCityCode,
  type BranchLocationDto,
} from './portal/branch.dto';

export {
  type ContractLookupRequestDto,
  type CustomerContractChargeBreakdownDto,
  type CustomerContractLookupDto,
  type SimulateVietQrSettlementRequestDto,
  type SimulateVietQrSettlementResponseDto,
  type VietQrSuspenseAckResponseDto,
} from './portal/customer-portal.dto';

export {
  LiquidationStatus,
  type LiquidationItemDto,
  type ReserveLiquidationRequestDto,
} from './portal/liquidation.dto';

export {
  type CreatePawnContractRequestDto,
  type PosSettlementAccrualQuoteDto,
  type PosContractSettlementQuoteDto,
  type PawnContractDetailDto,
  type PawnContractSummaryDto,
  type LedgerEntryDto,
  type AnttDk13RowDto,
  type PosDashboardSummaryDto,
  type UpdateVaultCustodyRequestDto,
  type CounterSettlementRequestDto,
  type StaffLoginRequestDto,
  type AuthenticatedStaffProfileDto,
  type StaffLoginResponseDto,
} from './pos/contract.dto';
