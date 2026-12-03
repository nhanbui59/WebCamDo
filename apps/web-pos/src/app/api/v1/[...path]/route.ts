import { NextRequest, NextResponse } from 'next/server';
import {
  POS_SECURE_SESSION_COOKIE_NAME,
  POS_SESSION_COOKIE_NAME,
  readBodyCapped,
  readPosSessionCookie,
  shouldUseSecureCookie,
  verifyPosSessionToken,
  verifySameOriginMutation,
} from '@/lib/pos-auth-cookie';
import { attachTrustedProxyHeaders } from '@/lib/pos-bff-net';

export const dynamic = 'force-dynamic';

const MAX_POS_BODY_BYTES = 256 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;

interface AllowedPosRouteRule {
  readonly method: 'GET' | 'POST' | 'PATCH';
  readonly pattern: RegExp;
}

const BASE_ALLOWED_POS_ROUTES: readonly AllowedPosRouteRule[] = [
  { method: 'POST', pattern: /^auth\/change-password$/ },
  { method: 'POST', pattern: /^auth\/logout-all$/ },
  { method: 'GET', pattern: /^branches$/ },
  { method: 'GET', pattern: /^leads$/ },
  { method: 'GET', pattern: /^leads\/[A-Za-z0-9_-]{1,80}$/ },
  { method: 'PATCH', pattern: /^leads\/[A-Za-z0-9_-]{1,80}\/claim$/ },
  { method: 'GET', pattern: /^pos\/dashboard$/ },
  { method: 'GET', pattern: /^pos\/contracts$/ },
  { method: 'GET', pattern: /^pos\/contracts\/[A-Za-z0-9_-]{1,80}$/ },
  { method: 'POST', pattern: /^pos\/contracts$/ },
  { method: 'POST', pattern: /^pos\/contracts\/[A-Za-z0-9_-]{1,80}\/settle$/ },
  { method: 'PATCH', pattern: /^pos\/contracts\/[A-Za-z0-9_-]{1,80}\/custody$/ },
  { method: 'GET', pattern: /^pos\/ledger$/ },
  { method: 'GET', pattern: /^pos\/antt-dk13$/ },
];

function isAllowedPosRoute(method: string, joinedPath: string): boolean {
  if (
    method === 'POST' &&
    joinedPath === 'pos/vietqr/simulate' &&
    process.env.ALLOW_VIETQR_SIMULATE === 'true'
  ) {
    return true;
  }
  return BASE_ALLOWED_POS_ROUTES.some(
    (rule) => rule.method === method && rule.pattern.test(joinedPath),
  );
}

async function proxyToCoreApi(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  if (!verifySameOriginMutation(request)) {
    return NextResponse.json(
      { message: 'Yêu cầu tác vụ bị từ chối do nguồn gốc (CSRF Origin/Sec-Fetch-Site) không hợp lệ.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const token = readPosSessionCookie(request);
  const staff = await verifyPosSessionToken(token);
  if (!staff || !token) {
    return NextResponse.json(
      { message: 'Phiên đăng nhập POS không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { path } = await context.params;
  if (
    !Array.isArray(path) ||
    path.length === 0 ||
    path.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\'))
  ) {
    return NextResponse.json(
      { message: 'Đường dẫn API nội bộ không hợp lệ.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const joinedPath = path.join('/');
  if (!isAllowedPosRoute(request.method, joinedPath)) {
    return NextResponse.json(
      { message: 'Tuyến API không được phép qua cổng vận hành POS.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let bodyBytes: Uint8Array | null = null;

  if (hasBody) {
    const rawCt = request.headers.get('content-type')?.trim();
    if (rawCt && !/^application\/json\b/i.test(rawCt)) {
      return NextResponse.json(
        { message: 'Cổng POS chỉ chấp nhận dữ liệu định dạng application/json.' },
        { status: 415, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    bodyBytes = await readBodyCapped(request, MAX_POS_BODY_BYTES);
    if (bodyBytes === null) {
      return NextResponse.json(
        { message: 'Kích thước dữ liệu gửi lên vượt quá giới hạn cho phép (256KB).' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } },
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
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Accept', request.headers.get('accept') ?? 'application/json');
  if (bodyBytes && bodyBytes.byteLength > 0) {
    headers.set('Content-Type', 'application/json');
  }

  for (const key of ['idempotency-key', 'x-idempotency-key']) {
    const val = request.headers.get(key);
    if (val && val.length <= 128) {
      headers.set('X-Idempotency-Key', val);
    }
  }
  attachTrustedProxyHeaders(headers, request);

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

    const proxiedResponse = new NextResponse(responseBody, {
      status: upstream.status,
      headers: responseHeaders,
    });

    // Clear stale session cookie when Core API rejects a revoked session (but NOT when change-password reports wrong current password)
    if (upstream.status === 401 && joinedPath !== 'auth/change-password') {
      const secure = shouldUseSecureCookie(request.headers, request.nextUrl.protocol);
      proxiedResponse.cookies.set({
        name: POS_SESSION_COOKIE_NAME,
        value: '',
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        path: '/',
        maxAge: 0,
        expires: new Date(0),
      });
      if (secure || request.cookies.has(POS_SECURE_SESSION_COOKIE_NAME)) {
        proxiedResponse.cookies.set({
          name: POS_SECURE_SESSION_COOKIE_NAME,
          value: '',
          httpOnly: true,
          sameSite: 'lax',
          secure: true,
          path: '/',
          maxAge: 0,
          expires: new Date(0),
        });
      }
    }

    return proxiedResponse;
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'TimeoutError';
    return NextResponse.json(
      {
        message: isTimeout
          ? 'Core API phản hồi quá thời gian quy định. Vui lòng thử lại.'
          : 'Không thể kết nối tới hệ thống Core API nội bộ. Vui lòng kiểm tra đường truyền.',
      },
      {
        status: isTimeout ? 504 : 502,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export const GET = proxyToCoreApi;
export const POST = proxyToCoreApi;
export const PATCH = proxyToCoreApi;
