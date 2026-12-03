import { isIP } from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { BRAND_446 } from '@webcamdo/contracts';

export const dynamic = 'force-dynamic';

const MAX_PORTAL_BODY_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;
const DEV_PROXY_SECRET_FALLBACK = 'camdo446_internal_proxy_secret_dev';

function isInsecureDevAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return process.env.ALLOW_INSECURE_DEV_SECRETS === 'true';
  }
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.ALLOW_INSECURE_DEV_SECRETS === 'true'
  );
}

function resolveConfiguredProxySecret(): string | null {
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

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  const ver = isIP(trimmed);
  if (ver === 4) {
    return trimmed;
  }
  if (ver === 6) {
    const lower = trimmed.toLowerCase();
    if (lower === '::1') return '127.0.0.1';
    return `${lower.split(':').slice(0, 4).join(':')}::/64`;
  }
  return '127.0.0.1';
}

function extractClientIp(request: NextRequest): string {
  if (process.env.TRUST_REVERSE_PROXY_HEADERS === 'true') {
    const cfIp = request.headers.get('cf-connecting-ip')?.trim();
    if (cfIp && isIP(cfIp)) {
      return normalizeIp(cfIp);
    }

    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp && isIP(realIp)) {
      return normalizeIp(realIp);
    }

    const xff = request.headers.get('x-forwarded-for');
    if (xff) {
      const parts = xff
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const candidate = parts[i]!;
        if (isIP(candidate)) {
          return normalizeIp(candidate);
        }
      }
    }
  }

  return '127.0.0.1';
}

/**
 * Verify same-origin for state-changing requests (POST/PATCH/PUT/DELETE).
 * Rejects cross-site browser requests via Sec-Fetch-Site or mismatched Origin.
 */
function isSameOriginMutation(request: NextRequest): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const rawOrigin = request.headers.get('origin')?.trim();
  if (rawOrigin) {
    try {
      const originHost = new URL(rawOrigin).host.toLowerCase();
      const forwardedHost = request.headers
        .get('x-forwarded-host')
        ?.split(',')[0]
        ?.trim()
        .toLowerCase();
      const directHost = request.headers.get('host')?.trim().toLowerCase();
      const nextUrlHost = request.nextUrl.host.toLowerCase();

      const allowedHosts = new Set(
        [forwardedHost, directHost, nextUrlHost].filter((h): h is string => Boolean(h)),
      );
      if (!allowedHosts.has(originHost)) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

async function readBodyCapped(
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

interface AllowedPortalRoute {
  readonly method: 'GET' | 'POST';
  readonly pattern: RegExp;
}

const PORTAL_PUBLIC_ALLOWLIST: readonly AllowedPortalRoute[] = [
  { method: 'GET', pattern: /^branches$/ },
  { method: 'GET', pattern: /^catalog\/valuation-models$/ },
  { method: 'POST', pattern: /^catalog\/calculate-quote$/ },
  { method: 'POST', pattern: /^leads$/ },
  { method: 'GET', pattern: /^liquidation$/ },
  { method: 'POST', pattern: /^liquidation\/[A-Za-z0-9_-]{1,64}\/reserve$/ },
  { method: 'POST', pattern: /^portal\/contracts\/lookup$/ },
];

function isAllowedPortalRoute(method: string, joinedPath: string): boolean {
  return PORTAL_PUBLIC_ALLOWLIST.some(
    (rule) => rule.method === method && rule.pattern.test(joinedPath),
  );
}

async function proxyToCoreApi(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  if (
    !Array.isArray(path) ||
    path.length === 0 ||
    path.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\'))
  ) {
    return NextResponse.json({ message: 'Đường dẫn truy vấn không hợp lệ.' }, { status: 400 });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    if (!isSameOriginMutation(request)) {
      return NextResponse.json(
        { message: 'Yêu cầu từ nguồn bên ngoài không được phép thực hiện thao tác này.' },
        { status: 403 },
      );
    }

    const rawCt = request.headers.get('content-type')?.trim();
    if (!rawCt || !/^application\/json\b/i.test(rawCt)) {
      return NextResponse.json(
        { message: 'Yêu cầu dữ liệu phải ở định dạng application/json.' },
        { status: 415 },
      );
    }
  }

  const joinedPath = path.join('/');
  if (!isAllowedPortalRoute(request.method, joinedPath)) {
    return NextResponse.json(
      { message: 'Cổng khách hàng không được phép truy cập đường dẫn nội bộ này.' },
      { status: 403 },
    );
  }

  let bodyBytes: Uint8Array | null = null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    bodyBytes = await readBodyCapped(request, MAX_PORTAL_BODY_BYTES);
    if (bodyBytes === null) {
      return NextResponse.json(
        { message: 'Dữ liệu gửi lên vượt quá kích thước cho phép (tối đa 64KB).' },
        { status: 413 },
      );
    }
  }

  const upstreamOrigin = (process.env.INTERNAL_API_ORIGIN ?? 'http://127.0.0.1:4000').replace(
    /\/+$/,
    '',
  );
  const search = request.nextUrl.search ?? '';
  const targetUrl = `${upstreamOrigin}/api/v1/${path.map(encodeURIComponent).join('/')}${search}`;

  const headers = new Headers();
  headers.set('Accept', request.headers.get('accept') ?? 'application/json');
  if (bodyBytes && bodyBytes.byteLength > 0) {
    headers.set('Content-Type', 'application/json');
  }
  const idempKey = request.headers.get('x-idempotency-key');
  if (idempKey && idempKey.length <= 128) {
    headers.set('X-Idempotency-Key', idempKey);
  }

  const proxySecret = resolveConfiguredProxySecret();
  if (proxySecret) {
    headers.set('x-real-client-ip', extractClientIp(request));
    headers.set('x-internal-proxy-secret', proxySecret);
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: bodyBytes && bodyBytes.byteLength > 0 ? (bodyBytes as BodyInit) : null,
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const responseBody = await upstream.text();
    const responseHeaders = new Headers({
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) {
      responseHeaders.set('Retry-After', retryAfter);
    }

    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    return NextResponse.json(
      {
        message: isTimeout
          ? 'Hệ thống xử lý quá thời gian chờ. Quý khách vui lòng thử lại sau giây lát.'
          : `Hệ thống đang tạm gián đoạn kết nối. Quý khách vui lòng thử lại hoặc gọi Hotline ${BRAND_446.hotlinePrimary}.`,
      },
      { status: isTimeout ? 504 : 502 },
    );
  }
}

export const GET = proxyToCoreApi;
export const POST = proxyToCoreApi;

export function PATCH(request: NextRequest): NextResponse {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json(
      { message: 'Yêu cầu từ nguồn bên ngoài không được phép thực hiện thao tác này.' },
      { status: 403 },
    );
  }
  const rawCt = request.headers.get('content-type')?.trim();
  if (!rawCt || !/^application\/json\b/i.test(rawCt)) {
    return NextResponse.json(
      { message: 'Yêu cầu dữ liệu phải ở định dạng application/json.' },
      { status: 415 },
    );
  }
  return NextResponse.json({ message: 'Phương thức không được phép.' }, { status: 405 });
}
export const PUT = PATCH;
export const DELETE = PATCH;
