/**
 * Strict allowlist validation and dynamic CSP builder for multi-platform ad tracking.
 * Used exclusively by the public Web Portal (never mounted on internal Web POS).
 */

export interface AdTrackingConfig {
  readonly gtmId: string | null;
  readonly ga4Id: string | null;
  readonly googleAdsId: string | null;
  readonly googleAdsLeadLabel: string | null;
  readonly googleAdsCallLabel: string | null;
  readonly googleAdsZaloLabel: string | null;
  readonly metaPixelId: string | null;
  readonly tiktokPixelId: string | null;
  readonly zaloPixelId: string | null;
}

const VALIDATORS = {
  gtmId: /^GTM-[A-Z0-9]{4,16}$/,
  ga4Id: /^G-[A-Z0-9]{4,20}$/,
  googleAdsId: /^AW-[A-Z0-9]{4,20}$/,
  googleAdsLabel: /^[A-Za-z0-9_-]{4,40}$/,
  metaPixelId: /^\d{8,24}$/,
  tiktokPixelId: /^[A-Z0-9]{10,32}$/,
  zaloPixelId: /^[A-Za-z0-9_-]{8,64}$/,
} as const;

function sanitizeId(raw: string | undefined, pattern: RegExp): string | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  return pattern.test(value) ? value : null;
}

export function resolveAdTrackingConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): AdTrackingConfig {
  return {
    gtmId: sanitizeId(env.NEXT_PUBLIC_GTM_ID, VALIDATORS.gtmId),
    ga4Id: sanitizeId(env.NEXT_PUBLIC_GA4_ID, VALIDATORS.ga4Id),
    googleAdsId: sanitizeId(env.NEXT_PUBLIC_GOOGLE_ADS_ID, VALIDATORS.googleAdsId),
    googleAdsLeadLabel: sanitizeId(
      env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL,
      VALIDATORS.googleAdsLabel,
    ),
    googleAdsCallLabel: sanitizeId(
      env.NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL,
      VALIDATORS.googleAdsLabel,
    ),
    googleAdsZaloLabel: sanitizeId(
      env.NEXT_PUBLIC_GOOGLE_ADS_ZALO_LABEL,
      VALIDATORS.googleAdsLabel,
    ),
    metaPixelId: sanitizeId(env.NEXT_PUBLIC_META_PIXEL_ID, VALIDATORS.metaPixelId),
    tiktokPixelId: sanitizeId(env.NEXT_PUBLIC_TIKTOK_PIXEL_ID, VALIDATORS.tiktokPixelId),
    zaloPixelId: sanitizeId(env.NEXT_PUBLIC_ZALO_PIXEL_ID, VALIDATORS.zaloPixelId),
  };
}

/**
 * Builds a strict Content-Security-Policy header for Web Portal.
 * External ad domains are allowlisted ONLY for configured platforms (or trusted
 * GTM destinations when GTM is enabled). Never enables wildcards, HTTP origins,
 * or `unsafe-eval` in production.
 */
export function buildPortalContentSecurityPolicy(
  isDev: boolean,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const cfg = resolveAdTrackingConfig(env);
  const enableAllTrustedViaGtm = Boolean(cfg.gtmId);

  const allowGoogle = Boolean(cfg.gtmId || cfg.ga4Id || cfg.googleAdsId);
  const allowMeta = Boolean(cfg.metaPixelId || enableAllTrustedViaGtm);
  const allowTikTok = Boolean(cfg.tiktokPixelId || enableAllTrustedViaGtm);
  const allowZalo = Boolean(cfg.zaloPixelId || enableAllTrustedViaGtm);

  const scriptSources = new Set<string>(["'self'", "'unsafe-inline'"]);
  if (isDev) {
    scriptSources.add("'unsafe-eval'");
  }
  const connectSources = new Set<string>(["'self'"]);
  const imgSources = new Set<string>(["'self'", 'data:', 'blob:']);
  const frameSources = new Set<string>(["'self'"]);

  if (allowGoogle) {
    scriptSources.add('https://www.googletagmanager.com');
    scriptSources.add('https://www.google-analytics.com');
    scriptSources.add('https://googleads.g.doubleclick.net');
    scriptSources.add('https://www.googleadservices.com');

    connectSources.add('https://www.googletagmanager.com');
    connectSources.add('https://www.google-analytics.com');
    connectSources.add('https://region1.google-analytics.com');
    connectSources.add('https://analytics.google.com');
    connectSources.add('https://stats.g.doubleclick.net');
    connectSources.add('https://googleads.g.doubleclick.net');
    connectSources.add('https://www.googleadservices.com');
    connectSources.add('https://www.google.com');
    connectSources.add('https://www.google.com.vn');

    imgSources.add('https://www.googletagmanager.com');
    imgSources.add('https://www.google-analytics.com');
    imgSources.add('https://www.google.com');
    imgSources.add('https://www.google.com.vn');
    imgSources.add('https://googleads.g.doubleclick.net');
    imgSources.add('https://www.googleadservices.com');

    frameSources.add('https://www.googletagmanager.com');
    frameSources.add('https://td.doubleclick.net');
    frameSources.add('https://bid.g.doubleclick.net');
  }

  if (allowMeta) {
    scriptSources.add('https://connect.facebook.net');
    connectSources.add('https://www.facebook.com');
    connectSources.add('https://connect.facebook.net');
    imgSources.add('https://www.facebook.com');
    frameSources.add('https://www.facebook.com');
  }

  if (allowTikTok) {
    scriptSources.add('https://analytics.tiktok.com');
    connectSources.add('https://analytics.tiktok.com');
    connectSources.add('https://analytics-sg.tiktok.com');
    imgSources.add('https://analytics.tiktok.com');
  }

  if (allowZalo) {
    scriptSources.add('https://sp.zalo.me');
    scriptSources.add('https://za.zdn.vn');
    connectSources.add('https://sp.zalo.me');
    connectSources.add('https://za.zdn.vn');
    connectSources.add('https://zalo.me');
    imgSources.add('https://sp.zalo.me');
    imgSources.add('https://za.zdn.vn');
  }

  const directives = [
    "default-src 'self'",
    `script-src ${Array.from(scriptSources).join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src ${Array.from(imgSources).join(' ')}`,
    `connect-src ${Array.from(connectSources).join(' ')}`,
    ...(frameSources.size > 1
      ? [`frame-src ${Array.from(frameSources).join(' ')}`]
      : []),
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  return directives.join('; ');
}
