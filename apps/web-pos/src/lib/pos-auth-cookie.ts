import { StaffRole, type AuthenticatedStaffProfileDto } from '@webcamdo/contracts';
import type { NextRequest } from 'next/server';

export const POS_SESSION_COOKIE_NAME = 'camdo446_pos_session';
export const POS_SECURE_SESSION_COOKIE_NAME = '__Host-camdo446_pos_session';

const DEV_FALLBACK_JWT_SECRET =
  'dev-only-camdo446-jwt-staff-secret-do-not-use-in-prod-2026!!';
const DEV_PROXY_SECRET_FALLBACK = 'camdo446_internal_proxy_secret_dev';
const VALID_STAFF_ROLES = new Set<string>(Object.values(StaffRole));

function isInsecureDevAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return process.env.ALLOW_INSECURE_DEV_SECRETS === 'true';
  }
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.ALLOW_INSECURE_DEV_SECRETS === 'true'
  );
}

export function resolvePosJwtSecret(): string {
  const raw = process.env.JWT_STAFF_SECRET?.trim();
  if (raw && raw.length >= 32 && !raw.startsWith('replace_with_')) {
    if (!isInsecureDevAllowed() && raw === DEV_FALLBACK_JWT_SECRET) {
      throw new Error('CRITICAL SECURITY CONFIG: Dev fallback JWT_STAFF_SECRET is forbidden.');
    }
    return raw;
  }
  if (isInsecureDevAllowed()) {
    return DEV_FALLBACK_JWT_SECRET;
  }
  throw new Error(
    'CRITICAL SECURITY CONFIG: JWT_STAFF_SECRET (>=32 random chars) is mandatory.',
  );
}

function decodeBase64UrlBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlUtf8(input: string): string {
  return new TextDecoder().decode(decodeBase64UrlBytes(input));
}

export interface PosJwtClaims {
  readonly sub: string;
  readonly staffCode: string;
  readonly fullName: string;
  readonly role: StaffRole;
  readonly homeBranchId: string;
  readonly accessibleBranchIds: readonly string[];
  readonly iat: number;
  readonly exp: number;
}

/**
 * Verifies HS256 POS Staff JWT using Web Crypto API (compatible with Next.js Edge Middleware & Node).
 * Fails closed (`null`) if signature, algorithm, expiration, role enum, or required claims are invalid.
 */
export async function verifyPosSessionToken(
  token: string | undefined | null,
): Promise<AuthenticatedStaffProfileDto | null> {
  if (!token) {
    return null;
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  if (!headerB64 || !payloadB64 || !sigB64) {
    return null;
  }

  try {
    const secret = resolvePosJwtSecret();
    const headerJson = JSON.parse(decodeBase64UrlUtf8(headerB64)) as { alg?: string };
    if (headerJson.alg !== 'HS256') {
      return null;
    }

    const encoder = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const signingBytes = encoder.encode(`${headerB64}.${payloadB64}`);
    const sigBytes = decodeBase64UrlBytes(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      cryptoKey,
      sigBytes as BufferSource,
      signingBytes as BufferSource,
    );
    if (!valid) {
      return null;
    }

    const claims = JSON.parse(decodeBase64UrlUtf8(payloadB64)) as Partial<PosJwtClaims>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof claims.exp !== 'number' ||
      claims.exp <= nowSec ||
      typeof claims.iat !== 'number' ||
      claims.iat > nowSec + 60 ||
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
    };
  } catch {
    return null;
  }
}

export function shouldUseSecureCookie(headers: Headers, urlProtocol: string): boolean {
  if (process.env.ALLOW_INSECURE_HTTP_COOKIE === 'true') {
    return false;
  }
  if (process.env.FORCE_SECURE_COOKIE === 'true' || urlProtocol === 'https:') {
    return true;
  }
  if (process.env.TRUST_REVERSE_PROXY_HEADERS === 'true') {
    const forwardedProto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if (forwardedProto === 'https') {
      return true;
    }
  }
  return false;
}

export function resolvePosSessionCookieName(secure: boolean): string {
  return secure ? POS_SECURE_SESSION_COOKIE_NAME : POS_SESSION_COOKIE_NAME;
}

export function readPosSessionCookie(request: NextRequest): string | undefined {
  return (
    request.cookies.get(POS_SECURE_SESSION_COOKIE_NAME)?.value ??
    request.cookies.get(POS_SESSION_COOKIE_NAME)?.value
  );
}

const ROUTE_ROLE_MATRIX: readonly { prefix: string; roles: readonly StaffRole[] }[] = [
  {
    prefix: '/accounting',
    roles: [
      StaffRole.BRANCH_MANAGER,
      StaffRole.HO_ACCOUNTANT,
      StaffRole.REGIONAL_DIRECTOR,
      StaffRole.SUPER_ADMIN,
    ],
  },
  {
    prefix: '/compliance',
    roles: [
      StaffRole.TELLER,
      StaffRole.BRANCH_MANAGER,
      StaffRole.HO_ACCOUNTANT,
      StaffRole.REGIONAL_DIRECTOR,
      StaffRole.SUPER_ADMIN,
    ],
  },
  {
    prefix: '/quick-pawn',
    roles: [
      StaffRole.TELLER,
      StaffRole.APPRAISER,
      StaffRole.BRANCH_MANAGER,
      StaffRole.SUPER_ADMIN,
    ],
  },
];

export function canRoleAccessPosPath(role: StaffRole, pathname: string): boolean {
  for (const rule of ROUTE_ROLE_MATRIX) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.roles.includes(role);
    }
  }
  return true;
}

/**
 * Bounded stream reader preventing OOM DoS on chunked Transfer-Encoding bodies.
 * Returns `null` immediately upon exceeding `maxBytes` without buffering remaining stream.
 */
export async function readBodyCapped(
  request: NextRequest,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const rawContentLen = request.headers.get('content-length');
  if (rawContentLen !== null) {
    const declared = Number(rawContentLen);
    if (!Number.isFinite(declared) || declared < 0 || declared > maxBytes) {
      return null;
    }
  }
  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    }
  } catch {
    return null;
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Enforces strict same-origin mutation checks against cross-site and same-site subdomain/port CSRF.
 */
export function verifySameOriginMutation(request: NextRequest): boolean {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
    return true;
  }

  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return false;
  }

  const originHeader = request.headers.get('origin')?.trim();
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      const expectedHost = (
        (process.env.TRUST_REVERSE_PROXY_HEADERS === 'true'
          ? request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
          : undefined) ||
        request.headers.get('host')?.trim() ||
        request.nextUrl.host
      ).toLowerCase();

      if (originUrl.host.toLowerCase() !== expectedHost) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (!secFetchSite) {
    // Non-browser scripts calling local BFF in automated checks may set X-Requested-With: CamDo446-POS
    if (request.headers.get('x-requested-with') !== 'CamDo446-POS') {
      return false;
    }
  }

  return true;
}

export function resolveConfiguredProxySecret(): string | null {
  const configured = process.env.INTERNAL_PROXY_SECRET?.trim();
  if (configured && configured.length >= 32) {
    if (!isInsecureDevAllowed() && configured === DEV_PROXY_SECRET_FALLBACK) {
      return null;
    }
    return configured;
  }
  if (isInsecureDevAllowed()) {
    return DEV_PROXY_SECRET_FALLBACK;
  }
  return null;
}
