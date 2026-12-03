import { NextRequest, NextResponse } from 'next/server';
import {
  POS_SECURE_SESSION_COOKIE_NAME,
  POS_SESSION_COOKIE_NAME,
  readPosSessionCookie,
  shouldUseSecureCookie,
  verifySameOriginMutation,
} from '@/lib/pos-auth-cookie';
import { attachTrustedProxyHeaders } from '@/lib/pos-bff-net';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!verifySameOriginMutation(request)) {
    return NextResponse.json(
      { message: 'Yêu cầu đăng xuất bị từ chối do nguồn gốc (Origin) không hợp lệ.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const token = readPosSessionCookie(request);
  if (token) {
    try {
      const upstreamOrigin = (process.env.INTERNAL_API_ORIGIN ?? 'http://127.0.0.1:4000').replace(
        /\/+$/,
        '',
      );
      const upstreamHeaders = new Headers({
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      });
      attachTrustedProxyHeaders(upstreamHeaders, request);
      await fetch(`${upstreamOrigin}/api/v1/auth/logout`, {
        method: 'POST',
        headers: upstreamHeaders,
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Best-effort forward to Core API; always clear cookie even if Core API is temporarily unreachable
    }
  }

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
  const secure = shouldUseSecureCookie(request.headers, request.nextUrl.protocol);

  response.cookies.set({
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
    response.cookies.set({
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
  return response;
}
