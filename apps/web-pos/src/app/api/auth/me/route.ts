import { NextRequest, NextResponse } from 'next/server';
import type { AuthenticatedStaffProfileDto } from '@webcamdo/contracts';
import {
  POS_SECURE_SESSION_COOKIE_NAME,
  POS_SESSION_COOKIE_NAME,
  readPosSessionCookie,
  shouldUseSecureCookie,
  verifyPosSessionToken,
} from '@/lib/pos-auth-cookie';

export const dynamic = 'force-dynamic';

function unwrapData<T>(raw: unknown): T {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw) && 'data' in raw) {
    const candidate = (raw as { data?: unknown }).data;
    if (candidate !== undefined) {
      return candidate as T;
    }
  }
  return raw as T;
}

function clearSessionCookies(request: NextRequest, response: NextResponse): void {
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
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = readPosSessionCookie(request);
  const staff = await verifyPosSessionToken(token);
  if (!staff || !token) {
    const unauthorizedRes = NextResponse.json(
      { message: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
    if (token) {
      clearSessionCookies(request, unauthorizedRes);
    }
    return unauthorizedRes;
  }

  // Verify live session revocation status against Core API (/api/v1/auth/me)
  try {
    const upstreamOrigin = (process.env.INTERNAL_API_ORIGIN ?? 'http://127.0.0.1:4000').replace(
      /\/+$/,
      '',
    );
    const upstream = await fetch(`${upstreamOrigin}/api/v1/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });

    if (upstream.status === 401 || upstream.status === 403) {
      const revokedRes = NextResponse.json(
        { message: 'Phiên đăng nhập đã bị thu hồi hoặc hết hiệu lực.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
      clearSessionCookies(request, revokedRes);
      return revokedRes;
    }

    if (upstream.ok) {
      const rawStaff: unknown = await upstream.json();
      const verifiedStaff = unwrapData<AuthenticatedStaffProfileDto>(rawStaff);
      return NextResponse.json(
        { staff: verifiedStaff, liveVerified: true },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  } catch {
    // If Core API is momentarily unreachable, return locally verified JWT claims so POS shell can show degraded offline banner cleanly
  }

  return NextResponse.json(
    { staff, liveVerified: false },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
