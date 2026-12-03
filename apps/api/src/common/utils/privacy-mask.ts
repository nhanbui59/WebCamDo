import type { VnLocalDate } from '@webcamdo/financial-engine';

/**
 * Masks full Vietnamese name for public portal lookup (e.g. "Nguyễn Văn Hoàng" -> "Nguyễn V. H***").
 */
export function maskVietnameseName(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return 'Khách H***';
  }
  if (parts.length === 1) {
    const firstChar = Array.from(parts[0]!)[0] ?? 'K';
    return `${firstChar}***`;
  }
  if (parts.length === 2) {
    const lastChar = Array.from(parts[1]!)[0] ?? 'H';
    return `${parts[0]} ${lastChar}***`;
  }

  const familyName = parts[0]!;
  const middleInitials = parts
    .slice(1, -1)
    .map((word) => `${Array.from(word)[0] ?? ''}.`)
    .join(' ');
  const givenChar = Array.from(parts[parts.length - 1]!)[0] ?? 'H';
  return `${familyName} ${middleInitials} ${givenChar}***`;
}

/**
 * Masks Citizen ID (CCCD 12 digits) -> "0790****6868"
 */
export function maskCccd(cccd: string): string {
  const digits = cccd.replace(/\D/g, '');
  if (digits.length < 6) {
    return '****' + digits.slice(-2);
  }
  return `${digits.slice(0, 4)}****${digits.slice(-4)}`;
}

/**
 * Masks Vietnamese mobile phone -> "0909***868"
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) {
    return '***' + digits.slice(-3);
  }
  return `${digits.slice(0, 4)}***${digits.slice(-3)}`;
}

/**
 * Extracts normalized last 4 digits of a phone number.
 */
export function extractPhoneLast4(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.slice(-4);
}

const PLATE_RE = /\b(\d{2}-?(?:[A-Z]\d?|[A-Z]{2}))[-\s]*(?:\d{3}[.\s]\d{2}|\d{4,5})\b/gi;
const DIGIT_SERIAL_RE = /\b[A-Z]{0,3}\d{10,17}\b/gi;
const ALNUM_SERIAL_RE = /\b(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\d)[A-Z0-9-]{8,}\b/gi;

/**
 * Produces a privacy-safe collateral summary for public portal lookup:
 * strips parenthetical internal notes, masks both legacy & new 5-digit Vietnamese license plates
 * (e.g. "59-T2 688.88" -> "59***88", "51L-123.45" -> "51***45") and numeric/alphanumeric IMEIs & VINs.
 */
export function maskAssetSummary(collateralDescription: string): string {
  return collateralDescription
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(PLATE_RE, (m) => `${m.slice(0, 2)}***${m.slice(-2)}`)
    .replace(DIGIT_SERIAL_RE, (m) => `****${m.slice(-3)}`)
    .replace(ALNUM_SERIAL_RE, (t) => `****${t.slice(-4)}`)
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Masks phone number on public anonymous catalog views down to trailing 3 digits ("*******344").
 */
export function maskPhonePublicMinimal(phoneOrMasked: string): string {
  const digits = phoneOrMasked.replace(/\D/g, '');
  if (digits.length < 3) {
    return '*******';
  }
  return `*******${digits.slice(-3)}`;
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD local date deterministically in UTC.
 */
export function addCalendarDaysVn(vnDate: VnLocalDate | string, days: number): VnLocalDate {
  const parts = vnDate.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const utcMs = Date.UTC(year, month - 1, day) + days * 86_400_000;
  const next = new Date(utcMs);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}` as VnLocalDate;
}
