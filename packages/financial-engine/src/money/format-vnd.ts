import { VndMoney } from './vnd-money';

export type VndCurrencySuffix = 'đ' | '₫' | 'VNĐ';

/**
 * Formats an integer VND amount (VndMoney, BigInt, integer string, or safe integer)
 * using deterministic dot-thousands grouping without floating-point conversion.
 *
 * Example: formatVndCurrency("30000000") === "30.000.000 đ"
 */
export function formatVndCurrency(
  value: VndMoney | bigint | string | number,
  suffix: VndCurrencySuffix = 'đ',
): string {
  const money = value instanceof VndMoney ? value : VndMoney.of(value);
  const raw = money.toBigInt();
  const isNegative = raw < 0n;
  const absDigits = (isNegative ? -raw : raw).toString();
  const grouped = absDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNegative ? '-' : ''}${grouped} ${suffix}`;
}

const VN_DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
] as const;

const VN_SCALE_UNITS = ['', 'nghìn', 'triệu', 'tỷ'] as const;

function readThreeDigitsVn(hundreds: number, tens: number, ones: number, showZeroHundred: boolean): string {
  const parts: string[] = [];

  if (hundreds > 0 || showZeroHundred) {
    parts.push(`${VN_DIGITS[hundreds]} trăm`);
  }

  if (tens === 0) {
    if (ones > 0) {
      if (hundreds > 0 || showZeroHundred) {
        parts.push('lẻ');
      }
      parts.push(VN_DIGITS[ones]!);
    }
    return parts.join(' ');
  }

  if (tens === 1) {
    parts.push('mười');
  } else {
    parts.push(`${VN_DIGITS[tens]} mươi`);
  }

  if (ones === 1) {
    parts.push(tens >= 2 ? 'mốt' : 'một');
  } else if (ones === 4 && tens >= 2) {
    parts.push('bốn');
  } else if (ones === 5) {
    parts.push('lăm');
  } else if (ones > 0) {
    parts.push(VN_DIGITS[ones]!);
  }

  return parts.join(' ');
}

/**
 * Deterministic BigInt Vietnamese legal money-in-words converter for pawn contracts & receipts.
 * Example: formatVndInWords("28000000") === "Hai mươi tám triệu đồng chẵn"
 */
export function formatVndInWords(value: VndMoney | bigint | string | number): string {
  const money = value instanceof VndMoney ? value : VndMoney.of(value);
  const raw = money.toBigInt();
  if (raw === 0n) {
    return 'Không đồng';
  }

  const isNegative = raw < 0n;
  let remaining = isNegative ? -raw : raw;
  const groups: number[] = [];

  while (remaining > 0n) {
    groups.push(Number(remaining % 1_000n));
    remaining /= 1_000n;
  }

  const groupWords: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const grp = groups[i]!;
    if (grp === 0) {
      // Emit "tỷ" boundary when higher billion groups exist and intermediate million/thousand/unit are zero
      if (i > 0 && i % 3 === 0 && groupWords.length > 0 && !groupWords[groupWords.length - 1]!.endsWith('tỷ')) {
        groupWords.push('tỷ');
      }
      continue;
    }

    const hundreds = Math.floor(grp / 100);
    const tens = Math.floor((grp % 100) / 10);
    const ones = grp % 10;
    const isMostSignificant = i === groups.length - 1;
    const tripletText = readThreeDigitsVn(hundreds, tens, ones, !isMostSignificant);

    const scaleIdx = i % 3;
    const billionRepeats = Math.floor(i / 3);
    const unitSuffix =
      scaleIdx === 0 && billionRepeats > 0
        ? Array(billionRepeats).fill('tỷ').join(' ')
        : (VN_SCALE_UNITS[scaleIdx] ?? '');
    groupWords.push(unitSuffix ? `${tripletText} ${unitSuffix}` : tripletText);
  }

  const joined = groupWords.join(' ').replace(/\s+/g, ' ').trim();
  const prefix = isNegative ? 'Âm ' : '';
  const body = `${prefix}${joined}`;
  const capitalized = body.charAt(0).toUpperCase() + body.slice(1);
  const isRoundThousand = (isNegative ? -raw : raw) % 1_000n === 0n;
  return isRoundThousand ? `${capitalized} đồng chẵn` : `${capitalized} đồng`;
}
