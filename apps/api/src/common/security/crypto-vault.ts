import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { BadRequestException } from '@nestjs/common';
import { StaffRole, type AuthenticatedStaffProfileDto } from '@webcamdo/contracts';

const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
) => Promise<Buffer>;

const DEV_FALLBACK_JWT_SECRET =
  'dev-only-camdo446-jwt-staff-secret-do-not-use-in-prod-2026!!';
export const DEV_FALLBACK_AES_HEX =
  '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';
const DEV_FALLBACK_BLIND_HEX =
  'f1e1d1c1b1a191817161514131211101f0e0d0c0b0a090807060504030201000';
const DEV_FALLBACK_VIETQR_SECRET = 'dev-only-camdo446-vietqr-hmac-secret-2026';

const ENC_PREFIX = 'enc:v1:';
const MAX_STAFF_JWT_TTL_SECONDS = 8 * 60 * 60;
const VALID_STAFF_ROLES = new Set<string>(Object.values(StaffRole));

/**
 * Fail-closed secret policy:
 * Insecure development fallbacks are NEVER permitted in `production` (even if
 * `ALLOW_INSECURE_DEV_SECRETS=true` is set!) and NEVER permitted when `NODE_ENV` is unset
 * unless explicitly opted in for local non-production dev (`ALLOW_INSECURE_DEV_SECRETS=true`)
 * or running inside automated tests (`NODE_ENV === 'test'`).
 */
export function isInsecureDevOrTestAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.ALLOW_INSECURE_DEV_SECRETS === 'true'
  );
}

function hasMinDistinctChars(value: string, minDistinct: number): boolean {
  return new Set(value).size >= minDistinct;
}

export function getJwtStaffSecret(): string {
  const raw = process.env.JWT_STAFF_SECRET?.trim();
  if (raw && raw.length >= 32 && !raw.startsWith('replace_with_')) {
    if (!isInsecureDevOrTestAllowed()) {
      if (raw === DEV_FALLBACK_JWT_SECRET || !hasMinDistinctChars(raw, 8)) {
        throw new Error(
          'CRITICAL SECURITY CONFIG: JWT_STAFF_SECRET lacks entropy or uses known dev fallback.',
        );
      }
    }
    return raw;
  }
  if (isInsecureDevOrTestAllowed()) {
    return DEV_FALLBACK_JWT_SECRET;
  }
  throw new Error(
    'CRITICAL SECURITY CONFIG: JWT_STAFF_SECRET (>=32 high-entropy random chars) is mandatory. Set ALLOW_INSECURE_DEV_SECRETS=true only for local dev.',
  );
}

export function getPiiAesKey(): Buffer {
  const raw = process.env.PII_AES_ENCRYPTION_KEY?.trim();
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    if (!isInsecureDevOrTestAllowed()) {
      if (raw.toLowerCase() === DEV_FALLBACK_AES_HEX || !hasMinDistinctChars(raw.toLowerCase(), 8)) {
        throw new Error(
          'CRITICAL SECURITY CONFIG: Sample or low-entropy PII_AES_ENCRYPTION_KEY is forbidden.',
        );
      }
    }
    return Buffer.from(raw, 'hex');
  }
  if (isInsecureDevOrTestAllowed()) {
    return Buffer.from(DEV_FALLBACK_AES_HEX, 'hex');
  }
  throw new Error(
    'CRITICAL SECURITY CONFIG: PII_AES_ENCRYPTION_KEY (64 hex chars = 32 bytes) is mandatory.',
  );
}

export function getPreviousPiiAesKeys(): Buffer[] {
  const rawList = process.env.PII_AES_PREVIOUS_KEYS?.trim();
  if (!rawList) {
    return [];
  }
  return rawList
    .split(',')
    .map((item) => item.trim())
    .filter((item) => /^[0-9a-fA-F]{64}$/.test(item))
    .map((hex) => Buffer.from(hex, 'hex'));
}

export function getBlindIndexHmacKey(): Buffer {
  const raw = process.env.PII_BLIND_INDEX_HMAC_KEY?.trim();
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    if (!isInsecureDevOrTestAllowed()) {
      if (raw.toLowerCase() === DEV_FALLBACK_BLIND_HEX || !hasMinDistinctChars(raw.toLowerCase(), 8)) {
        throw new Error(
          'CRITICAL SECURITY CONFIG: Sample or low-entropy PII_BLIND_INDEX_HMAC_KEY is forbidden.',
        );
      }
    }
    return Buffer.from(raw, 'hex');
  }
  if (isInsecureDevOrTestAllowed()) {
    return Buffer.from(DEV_FALLBACK_BLIND_HEX, 'hex');
  }
  throw new Error(
    'CRITICAL SECURITY CONFIG: PII_BLIND_INDEX_HMAC_KEY (64 hex chars = 32 bytes) is mandatory.',
  );
}

export function getVietQrWebhookSecret(): string {
  const raw = process.env.VIETQR_WEBHOOK_SECRET?.trim();
  if (raw && raw.length >= 16 && !raw.startsWith('replace_with_')) {
    if (!isInsecureDevOrTestAllowed()) {
      if (raw === DEV_FALLBACK_VIETQR_SECRET || !hasMinDistinctChars(raw, 6)) {
        throw new Error(
          'CRITICAL SECURITY CONFIG: Sample or low-entropy VIETQR_WEBHOOK_SECRET is forbidden.',
        );
      }
    }
    return raw;
  }
  if (isInsecureDevOrTestAllowed()) {
    return DEV_FALLBACK_VIETQR_SECRET;
  }
  throw new Error(
    'CRITICAL SECURITY CONFIG: VIETQR_WEBHOOK_SECRET (>=16 random chars) is mandatory.',
  );
}

/**
 * Encrypts an already-decrypted in-memory plaintext string unconditionally using AES-256-GCM.
 * Never skips strings beginning with `enc:v1:` (prevents ciphertext-injection oracle).
 */
export function encryptRawPlaintextForDisk(plaintext: string): string {
  if (!plaintext) {
    return plaintext;
  }
  const key = getPiiAesKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Encrypts sensitive PII fields at rest using AES-256-GCM with random 96-bit IV.
 */
export function encryptPiiField(plaintext: string): string {
  if (!plaintext || plaintext.startsWith(ENC_PREFIX)) {
    return plaintext;
  }
  return encryptRawPlaintextForDisk(plaintext);
}

function tryDecryptWithKey(key: Buffer, iv: Buffer, authTag: Buffer, ciphertext: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Decrypts AES-256-GCM ciphertext (`enc:v1:...`), supporting seamless key rotation via `PII_AES_PREVIOUS_KEYS`.
 */
export function decryptPiiFieldWithMeta(stored: string): {
  value: string;
  usedPreviousKey: boolean;
} {
  if (!stored || !stored.startsWith(ENC_PREFIX)) {
    return { value: stored, usedPreviousKey: false };
  }
  const payload = stored.slice(ENC_PREFIX.length);
  const parts = payload.split(':');
  if (
    parts.length !== 3 ||
    !/^[0-9a-fA-F]{24}$/.test(parts[0]!) ||
    !/^[0-9a-fA-F]{32}$/.test(parts[1]!) ||
    !/^[0-9a-fA-F]*$/.test(parts[2]!)
  ) {
    throw new Error('Malformed encrypted PII field envelope.');
  }
  const iv = Buffer.from(parts[0]!, 'hex');
  const authTag = Buffer.from(parts[1]!, 'hex');
  const ciphertext = Buffer.from(parts[2]!, 'hex');

  const primaryKey = getPiiAesKey();
  try {
    return {
      value: tryDecryptWithKey(primaryKey, iv, authTag, ciphertext),
      usedPreviousKey: false,
    };
  } catch (primaryErr) {
    const previousKeys = getPreviousPiiAesKeys();
    for (const prevKey of previousKeys) {
      try {
        return {
          value: tryDecryptWithKey(prevKey, iv, authTag, ciphertext),
          usedPreviousKey: true,
        };
      } catch {
        // Continue trying remaining previous keys in keyring
      }
    }
    throw primaryErr;
  }
}

export function decryptPiiField(stored: string): string {
  return decryptPiiFieldWithMeta(stored).value;
}

export function isEncryptedPiiField(value: string | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/**
 * Computes deterministic HMAC-SHA256 blind index for exact lookup without exposing plaintext.
 */
export function computeBlindIndex(normalizedValue: string): string {
  return createHmac('sha256', getBlindIndexHmacKey())
    .update(normalizedValue, 'utf8')
    .digest('hex');
}

export function hashPasswordScrypt(password: string, saltHex?: string): string {
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, Buffer.from(salt, 'hex'), 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function hashPasswordScryptAsync(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const saltBuf = Buffer.from(parts[1]!, 'hex');
  const expectedBuf = Buffer.from(parts[2]!, 'hex');
  const actualBuf = scryptSync(password, saltBuf, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export async function verifyPasswordScryptAsync(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const saltBuf = Buffer.from(parts[1]!, 'hex');
  const expectedBuf = Buffer.from(parts[2]!, 'hex');
  const actualBuf = await scryptAsync(password, saltBuf, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export interface StaffJwtClaims {
  readonly sub: string;
  readonly staffCode: string;
  readonly fullName: string;
  readonly role: StaffRole;
  readonly homeBranchId: string;
  readonly accessibleBranchIds: readonly string[];
  readonly tokenVersion?: number;
  readonly jti?: string;
  readonly iat: number;
  readonly exp: number;
}

export type VerifiedStaffJwtPayload = AuthenticatedStaffProfileDto & {
  tokenVersion?: number;
  jti?: string;
  exp?: number;
};

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

export function signStaffJwt(
  staff: AuthenticatedStaffProfileDto,
  ttlSeconds = MAX_STAFF_JWT_TTL_SECONDS,
  tokenVersion = 1,
  jti: string = randomUUID(),
): { token: string; expiresAtIso: string; jti: string } {
  const clampedTtl = Math.min(Math.floor(ttlSeconds), MAX_STAFF_JWT_TTL_SECONDS);
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + clampedTtl;
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims: StaffJwtClaims = {
    sub: staff.id,
    staffCode: staff.staffCode,
    fullName: staff.fullName,
    role: staff.role,
    homeBranchId: staff.homeBranchId,
    accessibleBranchIds: [...staff.accessibleBranchIds],
    tokenVersion,
    jti,
    iat: nowSec,
    exp: expSec,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = createHmac('sha256', getJwtStaffSecret()).update(signingInput, 'utf8').digest();
  const sigB64 = base64UrlEncode(sig);
  return {
    token: `${signingInput}.${sigB64}`,
    expiresAtIso: new Date(expSec * 1000).toISOString(),
    jti,
  };
}

export function verifyStaffJwt(token: string): VerifiedStaffJwtPayload | null {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  if (!headerB64 || !payloadB64 || !sigB64) {
    return null;
  }

  try {
    const headerJson = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
    };
    if (headerJson.alg !== 'HS256') {
      return null;
    }

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = createHmac('sha256', getJwtStaffSecret())
      .update(signingInput, 'utf8')
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }

    const claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<StaffJwtClaims>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof claims.exp !== 'number' ||
      claims.exp <= nowSec ||
      typeof claims.iat !== 'number' ||
      claims.iat > nowSec + 60 ||
      claims.exp - claims.iat > MAX_STAFF_JWT_TTL_SECONDS + 60 ||
      typeof claims.sub !== 'string' ||
      claims.sub.trim().length === 0 ||
      typeof claims.staffCode !== 'string' ||
      claims.staffCode.trim().length === 0 ||
      typeof claims.fullName !== 'string' ||
      typeof claims.role !== 'string' ||
      !VALID_STAFF_ROLES.has(claims.role) ||
      typeof claims.homeBranchId !== 'string' ||
      !Array.isArray(claims.accessibleBranchIds)
    ) {
      return null;
    }

    return {
      id: claims.sub,
      staffCode: claims.staffCode,
      fullName: claims.fullName,
      role: claims.role as StaffRole,
      homeBranchId: claims.homeBranchId,
      accessibleBranchIds: claims.accessibleBranchIds.filter(
        (id): id is string => typeof id === 'string',
      ),
      ...(typeof claims.tokenVersion === 'number' ? { tokenVersion: claims.tokenVersion } : {}),
      ...(typeof claims.jti === 'string' && claims.jti.length > 0 ? { jti: claims.jti } : {}),
      exp: claims.exp,
    };
  } catch {
    return null;
  }
}

export function computeVietQrWebhookSignature(rawPayload: Buffer | string): string {
  const buf = typeof rawPayload === 'string' ? Buffer.from(rawPayload, 'utf8') : rawPayload;
  return createHmac('sha256', getVietQrWebhookSecret()).update(buf).digest('hex');
}

export function verifyVietQrWebhookSignature(
  rawPayload: Buffer | string,
  signatureHeader: string | undefined,
): boolean {
  if (!signatureHeader || signatureHeader.trim().length === 0) {
    return false;
  }
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(cleaned)) {
    return false;
  }
  const expectedHex = computeVietQrWebhookSignature(rawPayload);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(cleaned, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Strips ASCII control chars, Unicode BiDi override/isolate spoofing chars, and zero-width chars.
 */
export function sanitizeCleanText(input: string | undefined | null): string {
  if (!input) {
    return '';
  }
  return input
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Rejects user-supplied ciphertext-envelope prefixes (`enc:v1:...`) with 400 BadRequest.
 */
export function assertNoCiphertextEnvelope(
  input: string | undefined | null,
  fieldLabel = 'Dữ liệu đầu vào',
): void {
  if (typeof input === 'string' && /^enc:v\d+:/i.test(input.trim())) {
    throw new BadRequestException(`${fieldLabel} chứa tiền tố định dạng không hợp lệ.`);
  }
}
