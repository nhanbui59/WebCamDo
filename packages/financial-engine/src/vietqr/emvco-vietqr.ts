import { VndMoney } from '../money/vnd-money';

export interface VietQrEmvCoParams {
  readonly bankBin: string;
  readonly accountNo: string;
  readonly amountVnd?: VndMoney | bigint | string | number | undefined;
  readonly transferMemo?: string | undefined;
}

function encodeUtf8Bytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let cp = str.codePointAt(i)!;
    if (cp > 0xffff) {
      i += 1;
    }
    if (cp <= 0x7f) {
      bytes.push(cp);
    } else if (cp <= 0x7ff) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

function formatTlv(tag: string, value: string): string {
  const byteLen = encodeUtf8Bytes(value).length;
  if (byteLen > 99) {
    throw new RangeError(`EMVCo TLV tag ${tag} value exceeds 99 bytes (${byteLen}).`);
  }
  return `${tag}${String(byteLen).padStart(2, '0')}${value}`;
}

function sanitizeAsciiEmvMemo(memo: string): string {
  return memo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (ch) => (ch === 'đ' ? 'd' : 'D'))
    .replace(/[^A-Za-z0-9 _.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);
}

/**
 * Computes ISO/IEC 13239 CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, xorOut 0x0000)
 * as 4 uppercase hex digits per EMVCo Merchant-Presented QR Specification.
 */
export function computeEmvCoCrc16(payloadWithoutCrcValue: string): string {
  const bytes = encodeUtf8Bytes(payloadWithoutCrcValue);
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i]! << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Builds deterministic Napas 247 VietQR EMVCo payload string locally without sending
 * customer contract codes or payment amounts to third-party QR image servers.
 */
export function buildVietQrEmvCoPayload(params: VietQrEmvCoParams): string {
  const bankBin = params.bankBin.trim();
  const accountNo = params.accountNo.trim();
  if (!/^\d{6}$/.test(bankBin)) {
    throw new RangeError('VietQR bankBin must be a 6-digit Napas BIN.');
  }
  if (!/^[A-Za-z0-9]{4,24}$/.test(accountNo)) {
    throw new RangeError('VietQR accountNo must be 4–24 alphanumeric characters.');
  }

  const amountBig =
    params.amountVnd !== undefined && params.amountVnd !== ''
      ? (params.amountVnd instanceof VndMoney
          ? params.amountVnd
          : VndMoney.of(params.amountVnd)
        ).toBigInt()
      : 0n;

  const isDynamic = amountBig > 0n;
  const beneficiaryOrg = formatTlv('00', bankBin) + formatTlv('01', accountNo);
  const merchantAccountInfo = formatTlv(
    '38',
    formatTlv('00', 'A000000727') + formatTlv('01', beneficiaryOrg) + formatTlv('02', 'QRIBFTTA'),
  );

  const segments: string[] = [
    formatTlv('00', '01'),
    formatTlv('01', isDynamic ? '12' : '11'),
    merchantAccountInfo,
    formatTlv('53', '704'),
  ];

  if (isDynamic) {
    segments.push(formatTlv('54', amountBig.toString()));
  }

  segments.push(formatTlv('58', 'VN'));

  const cleanMemo = params.transferMemo ? sanitizeAsciiEmvMemo(params.transferMemo) : '';
  if (cleanMemo.length > 0) {
    segments.push(formatTlv('62', formatTlv('08', cleanMemo)));
  }

  const crcInput = `${segments.join('')}6304`;
  const crcHex = computeEmvCoCrc16(crcInput);
  return `${crcInput}${crcHex}`;
}
