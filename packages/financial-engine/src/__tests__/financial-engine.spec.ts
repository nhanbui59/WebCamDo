import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VndMoney,
  FixedClock,
  diffCalendarDays,
  addCalendarDays,
  calculatePeriodCharges,
  calculateOverduePenalty,
  calculateSettlementAccrual,
  allocatePartialPrincipalPaydown,
  computeNextDueDateAfterRenewal,
  MIN_ACTIVE_PAWN_PRINCIPAL_VND,
  formatVndCurrency,
  formatVndInWords,
  computeEmvCoCrc16,
  buildVietQrEmvCoPayload,
  DEFAULT_PRODUCT_POLICIES,
  MAX_STATUTORY_ANNUAL_INTEREST_BPS,
  resolveProductPolicy,
} from '../../dist/index.js';

describe('@webcamdo/financial-engine Golden Suite', () => {
  it('rejects floating-point numbers and preserves exact 1-VND allocation sum', () => {
    assert.throws(() => VndMoney.of(100_000.5), RangeError);

    const amount = VndMoney.of(10_000_000n);
    const parts = amount.allocate([1, 1, 1]);
    assert.equal(parts.length, 3);
    assert.equal(parts[0].toBigInt(), 3_333_334n);
    assert.equal(parts[1].toBigInt(), 3_333_333n);
    assert.equal(parts[2].toBigInt(), 3_333_333n);

    const sum = parts.reduce((acc, p) => acc.add(p), VndMoney.ZERO);
    assert.equal(sum.equals(amount), true);
  });

  it('enforces 20%/year statutory interest cap and separates interest from fees', () => {
    /** @type {import('../../dist/index.js').ContractPolicySnapshot} */
    const illegalPolicy = {
      policyVersion: 1,
      productCode: 'CAVET_XM',
      annualStatutoryInterestBps: 2_400, // 24% -> illegal
      monthlyAppraisalFeeBps: 100,
      monthlyStorageFeeBps: 200,
      cycleDays: 30,
      gracePeriodDays: 3,
      minimumChargeDays: 5,
    };

    assert.throws(
      () => calculatePeriodCharges(VndMoney.of(20_000_000n), 30, illegalPolicy),
      RangeError,
    );

    /** @type {import('../../dist/index.js').ContractPolicySnapshot} */
    const compliantPolicy = {
      ...illegalPolicy,
      annualStatutoryInterestBps: 1_825, // 18.25% / year => exact 0.05%/day on 365-day basis
      monthlyAppraisalFeeBps: 150,       // 1.50% / 30 days
      monthlyStorageFeeBps: 200,         // 2.00% / 30 days
    };

    const breakdown = calculatePeriodCharges(VndMoney.of(20_000_000n), 30, compliantPolicy);
    assert.equal(breakdown.billedDays, 30);
    assert.equal(breakdown.statutoryInterest.toBigInt(), 300_000n); // 20M * 18.25% * 30 / 365
    assert.equal(breakdown.appraisalFee.toBigInt(), 300_000n);      // 20M * 1.50%
    assert.equal(breakdown.storageFee.toBigInt(), 400_000n);        // 20M * 2.00%
    assert.equal(breakdown.totalCharge.toBigInt(), 1_000_000n);
  });

  it('supports deterministic time-travel across Asia/Ho_Chi_Minh midnight cut-off', () => {
    // 2026-11-03 23:30:00 +07:00 is 2026-11-03T16:30:00Z
    const clock = new FixedClock('2026-11-03T16:30:00Z');
    const disbursementDate = clock.todayVn();
    assert.equal(disbursementDate, '2026-11-03');

    clock.advanceDays(30);
    assert.equal(clock.todayVn(), '2026-12-03');
    assert.equal(diffCalendarDays(disbursementDate, clock.todayVn()), 30);
  });

  it('formats integer VND strings deterministically without floating-point drift', () => {
    assert.equal(formatVndCurrency('30000000'), '30.000.000 đ');
    assert.equal(formatVndCurrency(VndMoney.of(15_500_000n)), '15.500.000 đ');
    assert.equal(formatVndCurrency(0n), '0 đ');
    assert.equal(formatVndCurrency('-450000'), '-450.000 đ');
    assert.equal(formatVndCurrency('20000000', '₫'), '20.000.000 ₫');
    assert.throws(() => formatVndCurrency(123.45), RangeError);
  });

  it('provides compliant DEFAULT_PRODUCT_POLICIES for all standard pawn categories', () => {
    const requiredCategories = [
      'MOTORBIKE_CAVET',
      'CAR_CAVET',
      'MOTORBIKE_CUSTODY',
      'PHONE_LAPTOP',
      'LUXURY_WATCH_GOLD',
      'LUXURY_BAG',
    ];

    for (const code of requiredCategories) {
      const policy = DEFAULT_PRODUCT_POLICIES[code];
      assert.equal(policy.productCode, code);
      assert.equal(BigInt(policy.annualStatutoryInterestBps) <= MAX_STATUTORY_ANNUAL_INTEREST_BPS, true);

      const charges = calculatePeriodCharges(VndMoney.of('30000000'), 30, policy);
      assert.equal(charges.totalCharge.isPositive(), true);
      assert.equal(
        charges.statutoryInterest.add(charges.appraisalFee).add(charges.storageFee).equals(charges.totalCharge),
        true,
      );
    }

    assert.equal(resolveProductPolicy('CAR_CAVET').productCode, 'CAR_CAVET');

    // Canonical 5 Categories verification
    const canonicalCategories = [
      'CAR',
      'MOTORBIKE',
      'PHONE',
      'LAPTOP',
      'CAMERA',
    ];

    for (const code of canonicalCategories) {
      const policy = resolveProductPolicy(code);
      assert.equal(policy.productCode, code);
      assert.equal(BigInt(policy.annualStatutoryInterestBps) <= MAX_STATUTORY_ANNUAL_INTEREST_BPS, true);

      const charges = calculatePeriodCharges(VndMoney.of('30000000'), 30, policy);
      assert.equal(charges.totalCharge.isPositive(), true);
      assert.equal(
        charges.statutoryInterest.add(charges.appraisalFee).add(charges.storageFee).equals(charges.totalCharge),
        true,
      );
    }

    assert.equal(resolveProductPolicy('CAR').productCode, 'CAR');
    assert.equal(resolveProductPolicy('MOTORBIKE').productCode, 'MOTORBIKE');
    assert.equal(resolveProductPolicy('PHONE').productCode, 'PHONE');
    assert.equal(resolveProductPolicy('LAPTOP').productCode, 'LAPTOP');
    assert.equal(resolveProductPolicy('CAMERA').productCode, 'CAMERA');
    assert.throws(() => resolveProductPolicy('UNKNOWN_CUSTOM_CODE'), RangeError);

    // BigInt ratios exceeding Number.MAX_SAFE_INTEGER allocate deterministically with 0 precision loss
    const hugeAmount = VndMoney.of(100_000_000_000_000_000_000n);
    const hugeParts = hugeAmount.allocate([60_000_000_000_000_000n, 40_000_000_000_000_000n]);
    assert.equal(hugeParts[0].toBigInt(), 60_000_000_000_000_000_000n);
    assert.equal(hugeParts[1].toBigInt(), 40_000_000_000_000_000_000n);
  });

  it('guarantees strictly non-decreasing overdue redemption accrual and prevents late-default arbitrage', () => {
    const policy = resolveProductPolicy('MOTORBIKE');
    const principal = VndMoney.of(28_000_000n);
    const dueClock = new FixedClock('2026-12-01T02:00:00Z');
    const nextDueDateVn = dueClock.todayVn();

    let prevRedeemTotal = 0n;
    for (let delta = -29; delta <= 90; delta += 1) {
      const evalClock = new FixedClock('2026-12-01T02:00:00Z');
      evalClock.advanceDays(delta);
      const accrual = calculateSettlementAccrual({
        outstandingPrincipal: principal,
        nextDueDateVn,
        todayVn: evalClock.todayVn(),
        policy,
        mode: 'REDEMPTION',
      });
      const currentTotal = accrual.totalChargeWithPenalty.toBigInt();
      assert.equal(
        currentTotal >= prevRedeemTotal,
        true,
        `Non-monotonic redemption charge at delta=${delta}: ${currentTotal} < ${prevRedeemTotal}`,
      );
      prevRedeemTotal = currentTotal;
    }

    const d33Clock = new FixedClock('2026-12-01T02:00:00Z');
    d33Clock.advanceDays(3);
    const d34Clock = new FixedClock('2026-12-01T02:00:00Z');
    d34Clock.advanceDays(4);
    const d60Clock = new FixedClock('2026-12-01T02:00:00Z');
    d60Clock.advanceDays(30);

    const acc33 = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      nextDueDateVn,
      todayVn: d33Clock.todayVn(),
      policy,
      mode: 'REDEMPTION',
    });
    const acc34 = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      nextDueDateVn,
      todayVn: d34Clock.todayVn(),
      policy,
      mode: 'REDEMPTION',
    });
    const acc60Overdue = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      nextDueDateVn,
      todayVn: d60Clock.todayVn(),
      policy,
      mode: 'REDEMPTION',
    });
    const twoNormalCycles = calculatePeriodCharges(principal, 30, policy).totalCharge.toBigInt() * 2n;

    assert.equal(acc34.totalChargeWithPenalty.toBigInt() > acc33.totalChargeWithPenalty.toBigInt(), true);
    assert.equal(acc60Overdue.totalChargeWithPenalty.toBigInt() > twoNormalCycles, true);
    assert.equal(calculateOverduePenalty(VndMoney.of(100_000_000n), 3, resolveProductPolicy('LAPTOP')).overduePenalty.toBigInt(), 0n);
    assert.equal(calculateOverduePenalty(VndMoney.of(100_000_000n), 4, resolveProductPolicy('LAPTOP')).overduePenalty.toBigInt(), 300_000n);
  });

  it('formats Vietnamese currency in words and generates valid Napas EMVCo VietQR CRC16', () => {
    assert.equal(formatVndInWords(0), 'Không đồng');
    assert.equal(formatVndInWords(1), 'Một đồng');
    assert.equal(formatVndInWords(15), 'Mười lăm đồng');
    assert.equal(formatVndInWords(21), 'Hai mươi mốt đồng');
    assert.equal(formatVndInWords(101), 'Một trăm lẻ một đồng');
    assert.equal(formatVndInWords(105), 'Một trăm lẻ năm đồng');
    assert.equal(formatVndInWords('28000000'), 'Hai mươi tám triệu đồng chẵn');
    assert.equal(formatVndInWords('1000000005'), 'Một tỷ không trăm lẻ năm đồng');

    assert.equal(computeEmvCoCrc16('123456789'), '29B1');

    const emv = buildVietQrEmvCoPayload({
      bankBin: '970422',
      accountNo: '044688889999',
      amountVnd: '980000',
      transferMemo: 'TT HD-446-8801',
    });
    assert.equal(emv.startsWith('00020101021238'), true);
    assert.equal(emv.includes('A000000727'), true);
    assert.equal(emv.includes('970422'), true);
    assert.equal(emv.includes('044688889999'), true);
    assert.equal(emv.includes('5406980000'), true);
    assert.equal(emv.includes('TT HD-446-8801'), true);
    assert.equal(emv.length > 80, true);
    assert.equal(computeEmvCoCrc16(emv.slice(0, -4)), emv.slice(-4));
  });

  it('allocatePartialPrincipalPaydown enforces 100.000 VND active principal floor and routes remainder to TK 3388 suspense without RangeError', () => {
    assert.equal(MIN_ACTIVE_PAWN_PRINCIPAL_VND, 100_000n);

    // Normal partial paydown well below principal - 100k
    const normal = allocatePartialPrincipalPaydown({
      outstandingPrincipal: VndMoney.of(10_000_000n),
      excessAfterRenewalCharges: VndMoney.of(3_000_000n),
    });
    assert.equal(normal.principalPaydown.toBigInt(), 3_000_000n);
    assert.equal(normal.newOutstandingPrincipal.toBigInt(), 7_000_000n);
    assert.equal(normal.customerOverpaymentSuspense.toBigInt(), 0n);

    // Overdue gap transfer: excessAfterRenewalCharges == 10_020_000n (> principal!)
    // Previously crashed with RangeError on negative principal; now caps paydown at 9_900_000n and credits 120_000n to 3388!
    const gapOverdue = allocatePartialPrincipalPaydown({
      outstandingPrincipal: VndMoney.of(10_000_000n),
      excessAfterRenewalCharges: VndMoney.of(10_020_000n),
    });
    assert.equal(gapOverdue.principalPaydown.toBigInt(), 9_900_000n);
    assert.equal(gapOverdue.newOutstandingPrincipal.toBigInt(), 100_000n);
    assert.equal(gapOverdue.customerOverpaymentSuspense.toBigInt(), 120_000n);
    assert.equal(
      gapOverdue.principalPaydown.add(gapOverdue.customerOverpaymentSuspense).toBigInt(),
      10_020_000n,
    );

    // Already at 100.000n floor: zero principal paydown, 100% of excess goes to 3388
    const atFloor = allocatePartialPrincipalPaydown({
      outstandingPrincipal: VndMoney.of(100_000n),
      excessAfterRenewalCharges: VndMoney.of(50_000n),
    });
    assert.equal(atFloor.principalPaydown.toBigInt(), 0n);
    assert.equal(atFloor.newOutstandingPrincipal.toBigInt(), 100_000n);
    assert.equal(atFloor.customerOverpaymentSuspense.toBigInt(), 50_000n);

    // Sub-100k edge principal: preserves at least 1 VND
    const subFloor = allocatePartialPrincipalPaydown({
      outstandingPrincipal: VndMoney.of(50_000n),
      excessAfterRenewalCharges: VndMoney.of(60_000n),
    });
    assert.equal(subFloor.principalPaydown.toBigInt(), 49_999n);
    assert.equal(subFloor.newOutstandingPrincipal.toBigInt(), 1n);
    assert.equal(subFloor.customerOverpaymentSuspense.toBigInt(), 10_001n);
  });

  it('anchors late renewal due dates safely and charges 0 on prepaid unstarted cycle redemptions while keeping 5-day minimum on day-0 origination', () => {
    const policy = resolveProductPolicy('LAPTOP'); // cycleDays=30, gracePeriodDays=3, minimumChargeDays=5
    const principal = VndMoney.of(20_000_000n);

    // 1. Early renewal (10 days before due): extends from currentNextDueDateVn (+30d)
    assert.equal(
      computeNextDueDateAfterRenewal({
        currentNextDueDateVn: '2026-12-01',
        todayVn: '2026-11-21',
        policy,
      }),
      '2026-12-31',
    );

    // 2. Grace-period renewal (2 days late, 0 overdue penalty): extends from currentNextDueDateVn
    assert.equal(
      computeNextDueDateAfterRenewal({
        currentNextDueDateVn: '2026-12-01',
        todayVn: '2026-12-03',
        policy,
      }),
      '2026-12-31',
    );

    // 3. Overdue renewal past grace (45 days overdue -> oldDue + 30 would still be in the past!):
    // Anchors at todayVn + 30 days so contract is genuinely active in the future!
    assert.equal(
      computeNextDueDateAfterRenewal({
        currentNextDueDateVn: '2026-10-01',
        todayVn: '2026-11-15',
        policy,
      }),
      addCalendarDays('2026-11-15', 30),
    );

    // 4. Day-0 origination early redemption: disbursed today, due in +30d -> bills minimumChargeDays (5 days)
    const day0Redeem = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      disbursedDateVn: '2026-11-01',
      nextDueDateVn: '2026-12-01',
      todayVn: '2026-11-01',
      policy,
      mode: 'REDEMPTION',
    });
    assert.equal(day0Redeem.billedDays, 5);
    assert.equal(day0Redeem.totalChargeWithPenalty.isPositive(), true);

    // Customer renewed early on 2026-11-15 so nextDueDateVn is 2026-12-31 (+46d in future -> elapsed = -16 < 0)
    // Redeeming on 2026-11-20 MUST bill 0 VND for the unstarted future cycle!
    const prepaidFutureRedeem = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      disbursedDateVn: '2026-11-01',
      nextDueDateVn: '2026-12-31',
      todayVn: '2026-11-20',
      policy,
      mode: 'REDEMPTION',
    });
    assert.equal(prepaidFutureRedeem.billedDays, 0);
    assert.equal(prepaidFutureRedeem.totalChargeWithPenalty.toBigInt(), 0n);

    // Customer renewed on exact due date 2026-12-01 (nextDueDateVn = 2026-12-31, disbursedDateVn = 2026-11-01)
    // Redeeming later that same day 2026-12-01 has 0 elapsed days in cycle 2 -> bills 0 VND!
    const sameDayAfterRenewRedeem = calculateSettlementAccrual({
      outstandingPrincipal: principal,
      disbursedDateVn: '2026-11-01',
      nextDueDateVn: '2026-12-31',
      todayVn: '2026-12-01',
      policy,
      mode: 'REDEMPTION',
    });
    assert.equal(sameDayAfterRenewRedeem.billedDays, 0);
    assert.equal(sameDayAfterRenewRedeem.totalChargeWithPenalty.toBigInt(), 0n);
  });
});
