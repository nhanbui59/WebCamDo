import { addCalendarDays, diffCalendarDays, type VnLocalDate } from '../clock/clock';
import { VndMoney } from '../money/vnd-money';

/**
 * Vietnamese Civil Code Article 468 statutory interest cap: 20.00% / year = 2000 basis points.
 * Overdue statutory interest penalty cap (Art. 468 §5b): 150% of in-term statutory rate.
 * Appraisal & collateral storage fees are tracked on separate general-ledger accounts.
 */
export const MAX_STATUTORY_ANNUAL_INTEREST_BPS = 2_000n;
/**
 * Minimum remaining active principal on a partial paydown (100.000 đ) so a non-redeeming
 * transfer can never leave a 0-VND zombie ACTIVE contract or negative principal.
 */
export const MIN_ACTIVE_PAWN_PRINCIPAL_VND = 100_000n;
const BPS_DENOMINATOR = 10_000n;
const DAYS_IN_YEAR_BASIS = 365n;

/**
 * Immutable snapshot frozen onto a PawnContract at the exact moment of disbursement.
 * Protects existing contracts from regression when HQ updates product pricing tables.
 */
export interface ContractPolicySnapshot {
  readonly policyVersion: number;
  readonly productCode: string;
  readonly annualStatutoryInterestBps: number; // e.g. 1825 = 18.25% / year (must be <= 2000)
  readonly monthlyAppraisalFeeBps: number;     // e.g. 120 = 1.20% / 30-day cycle
  readonly monthlyStorageFeeBps: number;       // e.g. 150 = 1.50% / 30-day cycle (vault custody)
  readonly cycleDays: number;                  // e.g. 30 days
  readonly gracePeriodDays: number;            // e.g. 3 days
  readonly minimumChargeDays: number;          // e.g. 5 days minimum when redeeming early
}

export interface PeriodChargeBreakdown {
  readonly billedDays: number;
  readonly statutoryInterest: VndMoney;
  readonly appraisalFee: VndMoney;
  readonly storageFee: VndMoney;
  readonly totalCharge: VndMoney;
}

export interface SettlementAccrualBreakdown extends PeriodChargeBreakdown {
  readonly overdueDays: number;
  readonly overduePenalty: VndMoney;
  readonly totalChargeWithPenalty: VndMoney;
}

export function assertValidPolicySnapshot(policy: ContractPolicySnapshot): void {
  if (
    !Number.isSafeInteger(policy.annualStatutoryInterestBps) ||
    policy.annualStatutoryInterestBps < 0 ||
    BigInt(policy.annualStatutoryInterestBps) > MAX_STATUTORY_ANNUAL_INTEREST_BPS
  ) {
    throw new RangeError(
      `Statutory annual interest (${policy.annualStatutoryInterestBps} bps) exceeds legal cap of ${MAX_STATUTORY_ANNUAL_INTEREST_BPS} bps (20%/year).`,
    );
  }
  if (policy.cycleDays <= 0) {
    throw new RangeError('cycleDays must be positive.');
  }
}

/**
 * Computes exact separated charges (Statutory Interest + Appraisal Fee + Storage Fee)
 * for an active principal over elapsed days using integer BigInt arithmetic.
 */
export function calculatePeriodCharges(
  outstandingPrincipal: VndMoney,
  elapsedDays: number,
  policy: ContractPolicySnapshot,
): PeriodChargeBreakdown {
  assertValidPolicySnapshot(policy);
  if (outstandingPrincipal.isNegative()) {
    throw new RangeError('Outstanding principal cannot be negative.');
  }

  const billedDays = Math.max(elapsedDays, policy.minimumChargeDays);
  const daysBig = BigInt(billedDays);
  const cycleDaysBig = BigInt(policy.cycleDays);

  const statutoryInterest = outstandingPrincipal.multiplyRatioHalfUp(
    BigInt(policy.annualStatutoryInterestBps) * daysBig,
    BPS_DENOMINATOR * DAYS_IN_YEAR_BASIS,
  );

  const appraisalFee = outstandingPrincipal.multiplyRatioHalfUp(
    BigInt(policy.monthlyAppraisalFeeBps) * daysBig,
    BPS_DENOMINATOR * cycleDaysBig,
  );

  const storageFee = outstandingPrincipal.multiplyRatioHalfUp(
    BigInt(policy.monthlyStorageFeeBps) * daysBig,
    BPS_DENOMINATOR * cycleDaysBig,
  );

  const totalCharge = statutoryInterest.add(appraisalFee).add(storageFee);

  return {
    billedDays,
    statutoryInterest,
    appraisalFee,
    storageFee,
    totalCharge,
  };
}

/**
 * Computes Civil Code Art. 468 overdue statutory penalty (150% of in-term statutory rate)
 * once a contract exceeds `nextDueDateVn + gracePeriodDays`.
 */
export function calculateOverduePenalty(
  outstandingPrincipal: VndMoney,
  daysPastDue: number,
  policy: ContractPolicySnapshot,
): { readonly overdueDays: number; readonly overduePenalty: VndMoney } {
  assertValidPolicySnapshot(policy);
  if (daysPastDue <= policy.gracePeriodDays || outstandingPrincipal.isZero()) {
    return { overdueDays: 0, overduePenalty: VndMoney.ZERO };
  }
  const overdueDays = daysPastDue;
  const overduePenalty = outstandingPrincipal.multiplyRatioHalfUp(
    BigInt(policy.annualStatutoryInterestBps) * 3n * BigInt(overdueDays),
    2n * BPS_DENOMINATOR * DAYS_IN_YEAR_BASIS,
  );
  return { overdueDays, overduePenalty };
}

export interface PartialPrincipalAllocationResult {
  readonly principalPaydown: VndMoney;
  readonly newOutstandingPrincipal: VndMoney;
  readonly customerOverpaymentSuspense: VndMoney;
}

/**
 * Safely allocates excess funds after renewal charges toward principal paydown while enforcing
 * a strict minimum active principal floor (`100.000 đ`, or `1 đ` if already below `100.000 đ`).
 * Any leftover excess is routed to customer overpayment suspense (`TK 3388`) so `newPrincipal`
 * never hits zero/negative on non-redeeming transfers.
 */
export function allocatePartialPrincipalPaydown(params: {
  readonly outstandingPrincipal: VndMoney;
  readonly excessAfterRenewalCharges: VndMoney;
  readonly minActivePrincipalVnd?: bigint;
}): PartialPrincipalAllocationResult {
  const {
    outstandingPrincipal,
    excessAfterRenewalCharges,
    minActivePrincipalVnd = MIN_ACTIVE_PAWN_PRINCIPAL_VND,
  } = params;

  if (!outstandingPrincipal.isPositive()) {
    throw new RangeError('Outstanding principal must be positive for partial paydown.');
  }
  if (excessAfterRenewalCharges.isNegative()) {
    throw new RangeError('Excess after renewal charges cannot be negative.');
  }
  if (minActivePrincipalVnd <= 0n) {
    throw new RangeError('Minimum active principal floor must be positive.');
  }

  const currentBig = outstandingPrincipal.toBigInt();
  const floorBig = currentBig >= minActivePrincipalVnd ? minActivePrincipalVnd : 1n;
  const maxPaydownBig = currentBig > floorBig ? currentBig - floorBig : 0n;
  const rawExcessBig = excessAfterRenewalCharges.toBigInt();
  const paydownBig = rawExcessBig > maxPaydownBig ? maxPaydownBig : rawExcessBig;
  const suspenseBig = rawExcessBig - paydownBig;

  const principalPaydown = VndMoney.of(paydownBig);
  return {
    principalPaydown,
    newOutstandingPrincipal: outstandingPrincipal.subtract(principalPaydown),
    customerOverpaymentSuspense: VndMoney.of(suspenseBig),
  };
}

/**
 * Computes the next due date after a period renewal:
 * - Early or on-time (`todayVn <= currentNextDueDateVn`), or within penalty-free grace period
 * when `currentNextDueDateVn + cycleDays > todayVn`: advances from `currentNextDueDateVn`.
 * - Past grace period (where customer paid overdue penalty up to `todayVn`) or deeply overdue
 * (`currentNextDueDateVn + cycleDays <= todayVn`): anchors from `todayVn + cycleDays` so a
 * freshly renewed contract never remains overdue or double-charges penalized days.
 */
export function computeNextDueDateAfterRenewal(params: {
  readonly currentNextDueDateVn: VnLocalDate;
  readonly todayVn: VnLocalDate;
  readonly policy: ContractPolicySnapshot;
}): VnLocalDate {
  const { currentNextDueDateVn, todayVn, policy } = params;
  assertValidPolicySnapshot(policy);
  const daysPastDue = diffCalendarDays(currentNextDueDateVn, todayVn);
  const candidateFromOldDue = addCalendarDays(currentNextDueDateVn, policy.cycleDays);
  if (
    daysPastDue > policy.gracePeriodDays ||
    diffCalendarDays(todayVn, candidateFromOldDue) <= 0
  ) {
    return addCalendarDays(todayVn, policy.cycleDays);
  }
  return candidateFromOldDue;
}

/**
 * Unified accrual calculation for Counter POS, Customer Portal Lookup, and VietQR Settlement:
 * - RENEWAL: charges one full cycle (`policy.cycleDays`) plus overdue penalty if past grace period.
 * - REDEMPTION: charges actual elapsed days in the current cycle (floored at `policy.minimumChargeDays`
 * when redeeming early in the initial/active cycle, `0` when a prepaid future cycle has not started yet,
 * or full `policy.cycleDays` + overdue penalty if past due).
 */
export function calculateSettlementAccrual(params: {
  readonly outstandingPrincipal: VndMoney;
  readonly nextDueDateVn: VnLocalDate;
  readonly todayVn: VnLocalDate;
  readonly policy: ContractPolicySnapshot;
  readonly mode: 'RENEWAL' | 'REDEMPTION';
  readonly disbursedDateVn?: VnLocalDate | undefined;
}): SettlementAccrualBreakdown {
  const { outstandingPrincipal, nextDueDateVn, todayVn, policy, mode, disbursedDateVn } = params;
  assertValidPolicySnapshot(policy);
  if (outstandingPrincipal.isNegative()) {
    throw new RangeError('Outstanding principal cannot be negative.');
  }

  const daysPastDue = diffCalendarDays(nextDueDateVn, todayVn);

  if (daysPastDue <= 0) {
    if (mode === 'RENEWAL') {
      const period = calculatePeriodCharges(outstandingPrincipal, policy.cycleDays, policy);
      return {
        ...period,
        overdueDays: 0,
        overduePenalty: VndMoney.ZERO,
        totalChargeWithPenalty: period.totalCharge,
      };
    }

    const rawElapsedInCycle = policy.cycleDays + daysPastDue;
    const isZeroDayIntoRenewedCycle =
      rawElapsedInCycle === 0 &&
      disbursedDateVn !== undefined &&
      diffCalendarDays(disbursedDateVn, todayVn) > 0;

    // Never bill minimumChargeDays for a prepaid future cycle that hasn't started yet!
    if (rawElapsedInCycle < 0 || isZeroDayIntoRenewedCycle) {
      return {
        billedDays: 0,
        statutoryInterest: VndMoney.ZERO,
        appraisalFee: VndMoney.ZERO,
        storageFee: VndMoney.ZERO,
        totalCharge: VndMoney.ZERO,
        overdueDays: 0,
        overduePenalty: VndMoney.ZERO,
        totalChargeWithPenalty: VndMoney.ZERO,
      };
    }

    const elapsedInCycle = Math.min(policy.cycleDays, rawElapsedInCycle);
    const period = calculatePeriodCharges(outstandingPrincipal, elapsedInCycle, policy);
    return {
      ...period,
      overdueDays: 0,
      overduePenalty: VndMoney.ZERO,
      totalChargeWithPenalty: period.totalCharge,
    };
  }

  // Contract is past nextDueDateVn: full cycle has elapsed; check grace period vs overdue penalty
  if (mode === 'REDEMPTION') {
    const totalCustodyDays = policy.cycleDays + daysPastDue;
    if (daysPastDue <= policy.gracePeriodDays) {
      const gracePeriod = calculatePeriodCharges(outstandingPrincipal, totalCustodyDays, policy);
      return {
        ...gracePeriod,
        overdueDays: 0,
        overduePenalty: VndMoney.ZERO,
        totalChargeWithPenalty: gracePeriod.totalCharge,
      };
    }

    // Past grace period on REDEMPTION:
    // - In-term statutory interest covers `policy.cycleDays` at 100% statutory rate, while all `daysPastDue`
    // overdue days are billed at 150% statutory rate in `overduePenalty` (BLDS Art. 468 §5b compliant, 0 double-count).
    // - Appraisal & collateral storage fees continue accruing across all `totalCustodyDays` in custody,
    // preventing non-monotonic drops at day `cycleDays + gracePeriodDays + 1` or late-default arbitrage.
    const inTermPeriod = calculatePeriodCharges(outstandingPrincipal, policy.cycleDays, policy);
    const fullCustodyPeriod = calculatePeriodCharges(outstandingPrincipal, totalCustodyDays, policy);
    const { overdueDays, overduePenalty } = calculateOverduePenalty(
      outstandingPrincipal,
      daysPastDue,
      policy,
    );
    const totalCharge = inTermPeriod.statutoryInterest
      .add(fullCustodyPeriod.appraisalFee)
      .add(fullCustodyPeriod.storageFee);

    return {
      billedDays: fullCustodyPeriod.billedDays,
      statutoryInterest: inTermPeriod.statutoryInterest,
      appraisalFee: fullCustodyPeriod.appraisalFee,
      storageFee: fullCustodyPeriod.storageFee,
      totalCharge,
      overdueDays,
      overduePenalty,
      totalChargeWithPenalty: totalCharge.add(overduePenalty),
    };
  }

  const period = calculatePeriodCharges(outstandingPrincipal, policy.cycleDays, policy);
  const { overdueDays, overduePenalty } = calculateOverduePenalty(
    outstandingPrincipal,
    daysPastDue,
    policy,
  );

  return {
    ...period,
    overdueDays,
    overduePenalty,
    totalChargeWithPenalty: period.totalCharge.add(overduePenalty),
  };
}
