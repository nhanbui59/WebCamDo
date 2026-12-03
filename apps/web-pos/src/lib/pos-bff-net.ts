import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import { resolveConfiguredProxySecret } from './pos-auth-cookie';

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

export function extractTrustedClientIp(request: NextRequest): string {
  const trustProxy = process.env.TRUST_REVERSE_PROXY_HEADERS === 'true';
  if (trustProxy) {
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

export function attachTrustedProxyHeaders(headers: Headers, request: NextRequest): void {
  const secret = resolveConfiguredProxySecret();
  if (secret) {
    headers.set('x-real-client-ip', extractTrustedClientIp(request));
    headers.set('x-internal-proxy-secret', secret);
  }
}
