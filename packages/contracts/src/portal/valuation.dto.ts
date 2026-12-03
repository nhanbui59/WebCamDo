import type { VndString } from '../enums/domain-enums';

/**
 * Canonical 5 Asset Categories for WebCamDo Fintech Platform
 */
export const CANONICAL_ASSET_CATEGORIES = [
  'CAR',
  'MOTORBIKE',
  'PHONE',
  'LAPTOP',
  'CAMERA',
] as const;

export type CanonicalAssetCategoryCode = (typeof CANONICAL_ASSET_CATEGORIES)[number];

export const LEGACY_ASSET_CATEGORIES = [
  'CAR_CAVET',
  'MOTORBIKE_CAVET',
  'MOTORBIKE_CUSTODY',
  'PHONE_LAPTOP',
  'LUXURY_WATCH_GOLD',
  'LUXURY_BAG',
] as const;

export type LegacyAssetCategoryCode = (typeof LEGACY_ASSET_CATEGORIES)[number];

export const AssetCategoryCode = {
  // Canonical 5 categories
  CAR: 'CAR',
  MOTORBIKE: 'MOTORBIKE',
  PHONE: 'PHONE',
  LAPTOP: 'LAPTOP',
  CAMERA: 'CAMERA',
  // Backward-compatibility legacy keys
  CAR_CAVET: 'CAR_CAVET',
  MOTORBIKE_CAVET: 'MOTORBIKE_CAVET',
  MOTORBIKE_CUSTODY: 'MOTORBIKE_CUSTODY',
  PHONE_LAPTOP: 'PHONE_LAPTOP',
  LUXURY_WATCH_GOLD: 'LUXURY_WATCH_GOLD',
  LUXURY_BAG: 'LUXURY_BAG',
} as const;

export type AnyAssetCategoryCode = CanonicalAssetCategoryCode | LegacyAssetCategoryCode;

export type AssetCategoryCode = CanonicalAssetCategoryCode | LegacyAssetCategoryCode;

/**
 * Normalization alias mapping: legacy codes mapped to canonical 5 categories.
 */
export const ASSET_CATEGORY_ALIASES: Readonly<Record<string, CanonicalAssetCategoryCode>> = {
  CAR: 'CAR',
  MOTORBIKE: 'MOTORBIKE',
  PHONE: 'PHONE',
  LAPTOP: 'LAPTOP',
  CAMERA: 'CAMERA',
  CAR_CAVET: 'CAR',
  MOTORBIKE_CAVET: 'MOTORBIKE',
  MOTORBIKE_CUSTODY: 'MOTORBIKE',
  PHONE_LAPTOP: 'PHONE',
  LUXURY_WATCH_GOLD: 'CAMERA',
  LUXURY_BAG: 'CAMERA',
};

export function normalizeAssetCategory(code: string): CanonicalAssetCategoryCode {
  return Object.hasOwn(ASSET_CATEGORY_ALIASES, code)
    ? ASSET_CATEGORY_ALIASES[code]!
    : 'MOTORBIKE';
}

export function isCanonicalAssetCategory(code: string): code is CanonicalAssetCategoryCode {
  return (CANONICAL_ASSET_CATEGORIES as readonly string[]).includes(code);
}

export const ValuationBrandCode = {
  HONDA: 'HONDA',
  YAMAHA: 'YAMAHA',
  OTO: 'OTO',
  APPLE: 'APPLE',
  SONY: 'SONY',
  CANON: 'CANON',
  DELL: 'DELL',
  ASUS: 'ASUS',
  WATCH_GOLD: 'WATCH_GOLD',
} as const;
export type ValuationBrandCode = (typeof ValuationBrandCode)[keyof typeof ValuationBrandCode];

export interface ValuationModelItemDto {
  readonly id: string;
  readonly brand: ValuationBrandCode;
  readonly categoryCode: AssetCategoryCode;
  readonly name: string;
  readonly minLoanVnd: VndString;
  readonly maxLoanVnd: VndString;
  readonly defaultLoanVnd: VndString;
  readonly stepVnd: VndString;
  readonly imageUrl: string;
  readonly badgeLabel: string;
  readonly doorstepEligible: boolean;
}

export interface CalculateQuoteRequestDto {
  readonly principalVnd: VndString;
  readonly termMonths: number;
  readonly categoryCode: AnyAssetCategoryCode | string;
}

export interface CalculateQuoteResponseDto {
  readonly principalVnd: VndString;
  readonly termMonths: number;
  readonly monthlyStatutoryInterestVnd: VndString;
  readonly monthlyAppraisalFeeVnd: VndString;
  readonly monthlyStorageFeeVnd: VndString;
  readonly monthlyTotalChargeVnd: VndString;
  readonly annualStatutoryRatePct: number;
  readonly earlyRedemptionPenaltyVnd: VndString;
  readonly doorstepEligible: boolean;
}
