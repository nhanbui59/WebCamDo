import type { VndString } from '../enums/domain-enums';
import type { AnyAssetCategoryCode, AssetCategoryCode } from './valuation.dto';

export const LiquidationStatus = {
  AVAILABLE: 'AVAILABLE',
  RESERVED: 'RESERVED',
  SOLD: 'SOLD',
  LOCKED_BY_CONTRACT: 'LOCKED_BY_CONTRACT',
} as const;
export type LiquidationStatus = (typeof LiquidationStatus)[keyof typeof LiquidationStatus];

export interface LiquidationItemDto {
  readonly id: string;
  readonly sku: string;
  readonly title: string;
  readonly categoryCode: AnyAssetCategoryCode;
  readonly imageUrl: string;
  readonly originalPriceVnd: VndString;
  readonly liquidationPriceVnd: VndString;
  readonly discountPct: number;
  readonly conditionSummary: string;
  readonly inspectionStepsCount: number;
  readonly branchId: string;
  readonly branchName: string;
  readonly status: LiquidationStatus;
  readonly sourceContractCode?: string | undefined;
  readonly reservedUntilIso?: string | undefined;
  readonly reservedByPhoneMasked?: string | undefined;
}

export interface ReserveLiquidationRequestDto {
  readonly customerName: string;
  readonly phone: string;
}
