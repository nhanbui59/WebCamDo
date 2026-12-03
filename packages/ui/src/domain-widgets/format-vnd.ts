import {
  formatVndCurrency,
  VndMoney,
  type VndCurrencySuffix,
} from '@webcamdo/financial-engine';

/**
 * Primary integer VND formatter for Cầm Đồ Thảo Ty ("30.000.000\u00A0đ").
 * Uses non-breaking space so the currency unit never wraps onto an orphan line.
 */
export function formatVnd(
  amountVnd: VndMoney | bigint | string | number,
  suffix: VndCurrencySuffix = 'đ',
): string {
  return formatVndCurrency(amountVnd, suffix).replace(/ ([đ₫])$/u, '\u00A0$1');
}

/**
 * Legacy-compatible VND display formatter with ₫ symbol ("30.000.000\u00A0₫").
 */
export function formatVndDisplay(amountVnd: VndMoney | bigint | string | number): string {
  return formatVndCurrency(amountVnd, '₫').replace(/ ([đ₫])$/u, '\u00A0$1');
}

/**
 * Compact Vietnamese money label using pure BigInt integer math (no IEEE-754 floats).
 * Examples:
 * - "15000000" -> "15\u00A0triệu"
 * - "15500000" -> "15,5\u00A0triệu"
 * - "1200000000" -> "1,2\u00A0tỷ"
 * - "850000" -> "850.000\u00A0đ"
 */
export function formatVndShort(amountVnd: VndMoney | bigint | string | number): string {
  const money = amountVnd instanceof VndMoney ? amountVnd : VndMoney.of(amountVnd);
  const raw = money.toBigInt();
  const sign = raw < 0n ? '-' : '';
  const abs = raw < 0n ? -raw : raw;

  const ONE_BILLION = 1_000_000_000n;
  const ONE_HUNDRED_MILLION = 100_000_000n;
  const ONE_MILLION = 1_000_000n;
  const ONE_HUNDRED_THOUSAND = 100_000n;

  if (abs >= ONE_BILLION) {
    const roundedTenths = (abs + ONE_HUNDRED_MILLION / 2n) / ONE_HUNDRED_MILLION;
    const whole = roundedTenths / 10n;
    const tenth = roundedTenths % 10n;
    return tenth > 0n
      ? `${sign}${whole},${tenth}\u00A0tỷ`
      : `${sign}${whole}\u00A0tỷ`;
  }

  if (abs >= ONE_MILLION) {
    const roundedTenths = (abs + ONE_HUNDRED_THOUSAND / 2n) / ONE_HUNDRED_THOUSAND;
    if (roundedTenths >= 10_000n) {
      const billionTenths = (abs + ONE_HUNDRED_MILLION / 2n) / ONE_HUNDRED_MILLION;
      const bWhole = billionTenths / 10n;
      const bTenth = billionTenths % 10n;
      return bTenth > 0n
        ? `${sign}${bWhole},${bTenth}\u00A0tỷ`
        : `${sign}${bWhole}\u00A0tỷ`;
    }
    const whole = roundedTenths / 10n;
    const tenth = roundedTenths % 10n;
    return tenth > 0n
      ? `${sign}${whole},${tenth}\u00A0triệu`
      : `${sign}${whole}\u00A0triệu`;
  }

  return formatVnd(money, 'đ');
}

/**
 * Masks customer full name for privacy-safe public display (e.g., "Nguyễn V. H***").
 */
export function maskCustomerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'Khách hàng ***';
  }
  if (parts.length === 1) {
    const first = parts[0]!;
    return `${first.slice(0, 1)}***`;
  }
  const familyName = parts[0]!;
  const givenName = parts[parts.length - 1]!;
  const middleInitials = parts
    .slice(1, -1)
    .map((segment) => `${segment.slice(0, 1)}.`)
    .join(' ');
  const givenPrefix = `${givenName.slice(0, 1)}***`;
  return middleInitials
    ? `${familyName} ${middleInitials} ${givenPrefix}`
    : `${familyName} ${givenPrefix}`;
}

/**
 * Masks phone number keeping prefix and last 3 digits (e.g., "0909***456").
 */
export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) {
    return '***';
  }
  return `${digits.slice(0, 4)}***${digits.slice(-3)}`;
}
