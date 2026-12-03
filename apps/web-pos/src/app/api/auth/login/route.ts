import { NextRequest, NextResponse } from 'next/server';
import type { StaffLoginResponseDto } from '@webcamdo/contracts';
import {
  POS_SECURE_SESSION_COOKIE_NAME,
  POS_SESSION_COOKIE_NAME,
  readBodyCapped,
  resolvePosSessionCookieName,
  shouldUseSecureCookie,
  verifySameOriginMutation,
} from '@/lib/pos-auth-cookie';
import { attachTrustedProxyHeaders } from '@/lib/pos-bff-net';

export const dynamic = 'force-dynamic';

const MAX_LOGIN_BODY_BYTES = 4 * 1024;

function unwrapData<T>(raw: unknown): T {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw) && 'data' in raw) {
    const candidate = (raw as { data?: unknown }).data;
    if (candidate !== undefined) {
      return candidate as T;
    }
  }
  return raw as T;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!verifySameOriginMutation(request)) {
    return NextResponse.json(
      { message: 'Yêu cầu đăng nhập bị từ chối do nguồn gốc (Origin) không hợp lệ.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!/^application\/json\b/i.test(contentType.trim())) {
    return NextResponse.json(
      { message: 'Định dạng yêu cầu phải là application/json.' },
      { status: 415, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const bodyBytes = await readBodyCapped(request, MAX_LOGIN_BODY_BYTES);
  if (bodyBytes === null) {
    return NextResponse.json(
      { message: 'Kích thước dữ liệu đăng nhập vượt quá giới hạn cho phép (4KB).' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (bodyBytes.byteLength === 0) {
    return NextResponse.json(
      { message: 'Dữ liệu đăng nhập không hợp lệ.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let parsed: { staffCode?: unknown; password?: unknown };
  try {
    const rawBody = new TextDecoder().decode(bodyBytes);
    parsed = JSON.parse(rawBody) as { staffCode?: unknown; password?: unknown };
  } catch {
    return NextResponse.json(
      { message: 'Định dạng JSON không hợp lệ.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (
    typeof parsed.staffCode !== 'string' ||
    typeof parsed.password !== 'string' ||
    parsed.staffCode.trim().length === 0 ||
    parsed.password.length === 0
  ) {
    return NextResponse.json(
      { message: 'Vui lòng nhập đầy đủ mã nhân viên và mật khẩu.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const upstreamOrigin = (process.env.INTERNAL_API_ORIGIN ?? 'http://127.0.0.1:4000').replace(
    /\/+$/,
    '',
  );

  try {
    const upstreamHeaders = new Headers({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    attachTrustedProxyHeaders(upstreamHeaders, request);

    const upstream = await fetch(`${upstreamOrigin}/api/v1/auth/login`, {
      method: 'POST',
      headers: upstreamHeaders,
      body: JSON.stringify({
        staffCode: parsed.staffCode.trim(),
        password: parsed.password,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });

    if (!upstream.ok) {
      let message = 'Mã nhân viên hoặc mật khẩu không chính xác.';
      try {
        const errJson = (await upstream.json()) as { message?: string | readonly string[] };
        if (Array.isArray(errJson.message)) {
          message = errJson.message.join('; ');
        } else if (typeof errJson.message === 'string' && errJson.message.trim().length > 0) {
          message = errJson.message;
        }
      } catch {
        // Keep generic message
      }
      const res = NextResponse.json(
        { message },
        { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
      );
      const retryAfter = upstream.headers.get('retry-after');
      if (retryAfter) {
        res.headers.set('Retry-After', retryAfter);
      }
      return res;
    }

    const rawJson: unknown = await upstream.json();
    const loginPayload = unwrapData<StaffLoginResponseDto>(rawJson);
    const mustChangePassword = Boolean(
      (loginPayload as { mustChangePassword?: boolean }).mustChangePassword ??
        (loginPayload.staff as { mustChangePassword?: boolean }).mustChangePassword,
    );
    const staffPayload = mustChangePassword
      ? { ...loginPayload.staff, mustChangePassword: true }
      : loginPayload.staff;

    const response = NextResponse.json(
      {
        staff: staffPayload,
        expiresAtIso: loginPayload.expiresAtIso,
        ...(mustChangePassword ? { mustChangePassword: true } : {}),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );

    const expiresDate = new Date(loginPayload.expiresAtIso);
    const maxAgeSec = Number.isFinite(expiresDate.getTime())
      ? Math.max(60, Math.floor((expiresDate.getTime() - Date.now()) / 1000))
      : 8 * 60 * 60;

    const secure = shouldUseSecureCookie(request.headers, request.nextUrl.protocol);
    const cookieName = resolvePosSessionCookieName(secure);

    // Clear alternate cookie name if switching between local HTTP and HTTPS tunnel
    const staleCookieName =
      cookieName === POS_SECURE_SESSION_COOKIE_NAME
        ? POS_SESSION_COOKIE_NAME
        : POS_SECURE_SESSION_COOKIE_NAME;
    if (request.cookies.has(staleCookieName)) {
      response.cookies.delete(staleCookieName);
    }

    response.cookies.set({
      name: cookieName,
      value: loginPayload.accessToken,
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: maxAgeSec,
    });

    return response;
  } catch {
    return NextResponse.json(
      {
        message:
          'Hệ thống xác thực Core API hiện đang bảo trì hoặc mất kết nối. Vui lòng thử lại sau.',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
