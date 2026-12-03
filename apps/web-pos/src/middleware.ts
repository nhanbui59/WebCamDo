import { NextRequest, NextResponse } from 'next/server';
import {
  canRoleAccessPosPath,
  readPosSessionCookie,
  verifyPosSessionToken,
} from '@/lib/pos-auth-cookie';

const PUBLIC_PATHS = ['/login', '/favicon.ico', '/icon', '/icon.svg'] as const;
const NO_STORE_CACHE_HEADER = 'private, no-cache, no-store, max-age=0, must-revalidate';

function isPublicPath(pathname: string): boolean {
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/auth/') ||
    PUBLIC_PATHS.includes(pathname as (typeof PUBLIC_PATHS)[number])
  ) {
    return true;
  }
  return false;
}

function withNoStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', NO_STORE_CACHE_HEADER);
  return response;
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const token = readPosSessionCookie(request);
  const staff = await verifyPosSessionToken(token);

  if (pathname === '/login') {
    if (staff) {
      return withNoStore(NextResponse.redirect(new URL('/', request.url)));
    }
    return withNoStore(NextResponse.next());
  }

  if (isPublicPath(pathname)) {
    return withNoStore(NextResponse.next());
  }

  if (!staff) {
    if (pathname.startsWith('/api/')) {
      return withNoStore(
        NextResponse.json(
          {
            statusCode: 401,
            message: 'Yêu cầu đăng nhập nhân sự Cầm Đồ Thảo Ty POS để truy cập nghiệp vụ nội bộ.',
          },
          { status: 401 },
        ),
      );
    }

    const loginUrl = new URL('/login', request.url);
    const nextTarget = `${pathname}${search}`;
    if (nextTarget && nextTarget !== '/' && nextTarget.startsWith('/') && !nextTarget.startsWith('//')) {
      loginUrl.searchParams.set('next', nextTarget);
    }
    return withNoStore(NextResponse.redirect(loginUrl));
  }

  // Enforce role-based page access in middleware
  if (!pathname.startsWith('/api/') && !canRoleAccessPosPath(staff.role, pathname)) {
    const fallbackUrl = new URL('/?forbidden=1', request.url);
    return withNoStore(NextResponse.redirect(fallbackUrl));
  }

  return withNoStore(NextResponse.next());
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
