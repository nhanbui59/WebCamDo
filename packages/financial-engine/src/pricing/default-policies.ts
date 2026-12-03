import { assertValidPolicySnapshot, type ContractPolicySnapshot } from './pawn-pricing';

export type CanonicalProductPolicyCode =
  | 'CAR'
  | 'MOTORBIKE'
  | 'PHONE'
  | 'LAPTOP'
  | 'CAMERA';

export type LegacyProductPolicyCode =
  | 'MOTORBIKE_CAVET'
  | 'CAR_CAVET'
  | 'MOTORBIKE_CUSTODY'
  | 'PHONE_LAPTOP'
  | 'LUXURY_WATCH_GOLD'
  | 'LUXURY_BAG';

export type DefaultProductPolicyCode = CanonicalProductPolicyCode | LegacyProductPolicyCode;

/**
 * Standard Cầm Đồ Thảo Ty product policy table.
 * All policies strictly comply with Civil Code Art. 468 statutory interest <= 2000 bps (20%/year)
 * while separating monthly appraisal & physical/document vault custody fees onto distinct GL accounts.
 */
export const DEFAULT_PRODUCT_POLICIES: Readonly<
  Record<DefaultProductPolicyCode, ContractPolicySnapshot>
> = {
  // ── Canonical 5 Categories ───────────────────────────────────────────
  CAR: {
    policyVersion: 1,
    productCode: 'CAR',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 50,          // 0.50%/30 days (document vault or fire-insured bay)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  MOTORBIKE: {
    policyVersion: 1,
    productCode: 'MOTORBIKE',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 150,       // 1.50%/30 days
    monthlyStorageFeeBps: 50,          // 0.50%/30 days
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  PHONE: {
    policyVersion: 1,
    productCode: 'PHONE',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 130,         // 1.30%/30 days (electronic anti-static dry cabinet)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  LAPTOP: {
    policyVersion: 1,
    productCode: 'LAPTOP',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 130,         // 1.30%/30 days (electronic anti-static dry cabinet)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  CAMERA: {
    policyVersion: 1,
    productCode: 'CAMERA',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 130,         // 1.30%/30 days (45% RH humidity vault)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },

  // ── Backward-Compatibility Legacy Policies ───────────────────────────
  MOTORBIKE_CAVET: {
    policyVersion: 1,
    productCode: 'MOTORBIKE_CAVET',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 150,       // 1.50%/30 days
    monthlyStorageFeeBps: 50,          // 0.50%/30 days (document vault custody)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  CAR_CAVET: {
    policyVersion: 1,
    productCode: 'CAR_CAVET',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 50,          // 0.50%/30 days (document vault custody)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  MOTORBIKE_CUSTODY: {
    policyVersion: 1,
    productCode: 'MOTORBIKE_CUSTODY',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 100,       // 1.00%/30 days
    monthlyStorageFeeBps: 150,         // 1.50%/30 days (covered garage & fire-insured vault)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  PHONE_LAPTOP: {
    policyVersion: 1,
    productCode: 'PHONE_LAPTOP',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 120,       // 1.20%/30 days
    monthlyStorageFeeBps: 130,         // 1.30%/30 days (anti-static dry-cabinet seal)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
  LUXURY_WATCH_GOLD: {
    policyVersion: 1,
    productCode: 'LUXURY_WATCH_GOLD',
    annualStatutoryInterestBps: 1_460, // 14.60%/year (~1.20%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 100,       // 1.00%/30 days
    monthlyStorageFeeBps: 80,          // 0.80%/30 days (high-security safe vault)
    cycleDays: 30,
    gracePeriodDays: 5,
    minimumChargeDays: 5,
  },
  LUXURY_BAG: {
    policyVersion: 1,
    productCode: 'LUXURY_BAG',
    annualStatutoryInterestBps: 1_825, // 18.25%/year (~1.50%/30 days, <= 20% cap)
    monthlyAppraisalFeeBps: 130,       // 1.30%/30 days
    monthlyStorageFeeBps: 100,         // 1.00%/30 days (climate-controlled vault)
    cycleDays: 30,
    gracePeriodDays: 3,
    minimumChargeDays: 5,
  },
};

for (const policy of Object.values(DEFAULT_PRODUCT_POLICIES)) {
  assertValidPolicySnapshot(policy);
}

const LEGACY_POLICY_ALIAS_MAP: Readonly<Record<string, CanonicalProductPolicyCode>> = {
  CAR_CAVET: 'CAR',
  MOTORBIKE_CAVET: 'MOTORBIKE',
  MOTORBIKE_CUSTODY: 'MOTORBIKE',
  PHONE_LAPTOP: 'PHONE',
  LUXURY_WATCH_GOLD: 'CAMERA',
  LUXURY_BAG: 'CAMERA',
};

export function isKnownProductPolicyCode(
  productCode: string,
): productCode is DefaultProductPolicyCode {
  return Object.prototype.hasOwnProperty.call(DEFAULT_PRODUCT_POLICIES, productCode);
}

/**
 * Resolves a standard product policy by code:
 * - Direct hit in DEFAULT_PRODUCT_POLICIES returns exact snapshot.
 * - Legacy alias fallback maps to canonical equivalent if direct hit misses.
 * - Unknown codes throw RangeError.
 */
export function resolveProductPolicy(productCode: string): ContractPolicySnapshot {
  if (typeof productCode !== 'string' || productCode.trim().length === 0) {
    throw new RangeError(`Unsupported product policy code: ${String(productCode)}`);
  }
  const normalized = productCode.trim().toUpperCase();
  if (isKnownProductPolicyCode(normalized)) {
    return DEFAULT_PRODUCT_POLICIES[normalized];
  }
  const alias = LEGACY_POLICY_ALIAS_MAP[normalized];
  if (alias && isKnownProductPolicyCode(alias)) {
    return DEFAULT_PRODUCT_POLICIES[alias];
  }
  throw new RangeError(`Unsupported product policy code: ${productCode}`);
}
