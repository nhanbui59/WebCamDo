/**
 * Immutable Value Object representing integer Vietnamese Dong (VNĐ).
 * Backed strictly by ES2022 BigInt — zero IEEE-754 floating-point drift.
 */
export class VndMoney {
  public static readonly ZERO = new VndMoney(0n);

  private readonly amount: bigint;

  private constructor(amount: bigint) {
    this.amount = amount;
  }

  public static of(value: bigint | number | string): VndMoney {
    if (typeof value === 'bigint') {
      return new VndMoney(value);
    }
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value)) {
        throw new RangeError(
          `VndMoney rejects non-integer or unsafe number (${value}). Pass BigInt or integer string.`,
        );
      }
      return new VndMoney(BigInt(value));
    }
    const normalized = value.trim();
    if (!/^-?\d+$/.test(normalized)) {
      throw new RangeError(`Invalid integer VND string: "${value}"`);
    }
    return new VndMoney(BigInt(normalized));
  }

  public toBigInt(): bigint {
    return this.amount;
  }

  public toString(): string {
    return this.amount.toString();
  }

  public isZero(): boolean {
    return this.amount === 0n;
  }

  public isNegative(): boolean {
    return this.amount < 0n;
  }

  public isPositive(): boolean {
    return this.amount > 0n;
  }

  public equals(other: VndMoney): boolean {
    return this.amount === other.amount;
  }

  public add(other: VndMoney): VndMoney {
    return new VndMoney(this.amount + other.amount);
  }

  public subtract(other: VndMoney): VndMoney {
    return new VndMoney(this.amount - other.amount);
  }

  /**
   * Multiplies amount by numerator / denominator using deterministic HALF_UP rounding to integer VND.
   * Used for exact basis-point and day-count calculations without floating-point intermediates.
   */
  public multiplyRatioHalfUp(numerator: bigint, denominator: bigint): VndMoney {
    if (denominator <= 0n) {
      throw new RangeError('Denominator must be strictly positive.');
    }
    const product = this.amount * numerator;
    const sign = product < 0n ? -1n : 1n;
    const absProduct = product < 0n ? -product : product;
    const quotient = absProduct / denominator;
    const remainder = absProduct % denominator;
    const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
    return new VndMoney(sign * rounded);
  }

  /**
   * Martin Fowler's Money Allocation pattern: splits an amount across ratios
   * guaranteeing sum(parts) === original amount (never loses or invents 1 đồng).
   * Accepts both safe non-negative integer numbers and arbitrary-precision non-negative BigInts.
   */
  public allocate(ratios: readonly (number | bigint)[]): VndMoney[] {
    if (ratios.length === 0) {
      throw new RangeError('Allocation ratios cannot be empty.');
    }
    const bigRatios = ratios.map((r) => {
      if (typeof r === 'bigint') {
        if (r < 0n) {
          throw new RangeError(`Allocation ratio must be a non-negative integer, got ${r}`);
        }
        return r;
      }
      if (!Number.isSafeInteger(r) || r < 0) {
        throw new RangeError(`Allocation ratio must be a non-negative integer, got ${r}`);
      }
      return BigInt(r);
    });
    const totalRatio = bigRatios.reduce((acc, r) => acc + r, 0n);
    if (totalRatio <= 0n) {
      throw new RangeError('Sum of allocation ratios must be positive.');
    }

    let remainder = this.amount;
    const results = bigRatios.map((r) => {
      const share = (this.amount * r) / totalRatio;
      remainder -= share;
      return share;
    });

    const step = remainder < 0n ? -1n : 1n;
    let remainingSteps = remainder < 0n ? -remainder : remainder;
    let idx = 0;
    while (remainingSteps > 0n) {
      if (bigRatios[idx]! > 0n) {
        results[idx] = results[idx]! + step;
        remainingSteps -= 1n;
      }
      idx = (idx + 1) % results.length;
    }

    return results.map((v) => new VndMoney(v));
  }
}
