'use client';

/**
 * Privacy-safe (Decree 13/2023/NĐ-CP compliant) conversion tracking & UTM attribution.
 * Strictly NEVER transmits customer PII (phone numbers, names, CCCD, addresses, or contract codes)
 * to third-party advertising pixels. Only sends anonymous business conversion signals & UTM tags.
 */

import type { AdTrackingConfig } from './ad-tracking-config';

const ATTRIBUTION_STORAGE_KEY = 'thaoty_ad_attribution';

const TRACKED_URL_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'gclid',
  'gbraid',
  'wbraid',
  'fbclid',
  'ttclid',
  'zclid',
] as const;

export type TrackedAttributionParam = (typeof TRACKED_URL_PARAMS)[number];
export type AdAttributionMap = Partial<Record<TrackedAttributionParam, string>>;

interface TrackerWindow extends Window {
  dataLayer?: Array<Record<string, unknown>>;
  gtag?: (...args: unknown[]) => void;
  fbq?: (...args: unknown[]) => void;
  ttq?: {
    track?: (event: string, payload?: Record<string, unknown>) => void;
  };
  za?: {
    track?: (event: string, payload?: Record<string, unknown>) => void;
  };
  __thaotyAdConfig?: AdTrackingConfig;
}

function getTrackerWindow(): TrackerWindow | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window as unknown as TrackerWindow;
}

function sanitizeParamValue(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  const cleaned = raw
    .replace(/[^\p{L}\p{N}_\-.:/ ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : null;
}

export function setRuntimeAdConfig(config: AdTrackingConfig): void {
  const win = getTrackerWindow();
  if (win) {
    win.__thaotyAdConfig = config;
  }
}

export function captureAdAttributionFromUrl(): AdAttributionMap {
  const win = getTrackerWindow();
  if (!win) {
    return {};
  }

  const existing = getStoredAdAttribution();
  const params = new URLSearchParams(win.location.search);
  const incoming: AdAttributionMap = {};
  let hasIncoming = false;

  for (const key of TRACKED_URL_PARAMS) {
    const val = sanitizeParamValue(params.get(key));
    if (val) {
      incoming[key] = val;
      hasIncoming = true;
    }
  }

  if (!hasIncoming) {
    return existing;
  }

  const merged: AdAttributionMap = { ...existing, ...incoming };
  try {
    win.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota/privacy-mode errors cleanly
  }
  return merged;
}

export function getStoredAdAttribution(): AdAttributionMap {
  const win = getTrackerWindow();
  if (!win) {
    return {};
  }
  try {
    const raw = win.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const safe: AdAttributionMap = {};
    for (const key of TRACKED_URL_PARAMS) {
      const val = typeof parsed[key] === 'string' ? sanitizeParamValue(parsed[key]) : null;
      if (val) {
        safe[key] = val;
      }
    }
    return safe;
  } catch {
    return {};
  }
}

/**
 * Formats a compact, sanitized ad attribution tag to attach to POS lead notes
 * so branch staff know which ad channel/campaign generated the inquiry.
 */
export function formatAttributionNote(): string | undefined {
  const attr = getStoredAdAttribution();
  const parts: string[] = [];

  if (attr.utm_source || attr.utm_medium) {
    parts.push([attr.utm_source, attr.utm_medium].filter(Boolean).join('/'));
  }
  if (attr.utm_campaign) {
    parts.push(`CD: ${attr.utm_campaign}`);
  }
  if (attr.utm_term) {
    parts.push(`KW: ${attr.utm_term}`);
  }
  if (attr.gclid || attr.gbraid || attr.wbraid) {
    parts.push('Google Ads');
  } else if (attr.fbclid) {
    parts.push('Facebook Ads');
  } else if (attr.ttclid) {
    parts.push('TikTok Ads');
  } else if (attr.zclid) {
    parts.push('Zalo Ads');
  }

  if (parts.length === 0) {
    return undefined;
  }
  return `[Nguồn Ads: ${parts.join(' | ')}]`.slice(0, 220);
}

function parseSafeVndNumber(vndString?: string): number {
  if (!vndString) {
    return 0;
  }
  const digits = vndString.replace(/\D/g, '');
  if (!digits) {
    return 0;
  }
  const num = Number(digits);
  return Number.isFinite(num) && num >= 0 && num <= 10_000_000_000 ? num : 0;
}

function pushDataLayer(payload: Record<string, unknown>): void {
  const win = getTrackerWindow();
  if (!win) {
    return;
  }
  win.dataLayer = win.dataLayer || [];
  win.dataLayer.push(payload);
}

export function trackLeadSubmitted(input: {
  readonly assetCategory: string;
  readonly appraisalMode: string;
  readonly estimatedLoanVnd?: string | undefined;
}): void {
  const win = getTrackerWindow();
  if (!win) {
    return;
  }
  const value = parseSafeVndNumber(input.estimatedLoanVnd);
  const attr = getStoredAdAttribution();
  const cfg = win.__thaotyAdConfig;

  pushDataLayer({
    event: 'generate_lead',
    asset_category: input.assetCategory,
    appraisal_mode: input.appraisalMode,
    value,
    currency: 'VND',
    ...(attr.utm_source ? { utm_source: attr.utm_source } : {}),
    ...(attr.utm_campaign ? { utm_campaign: attr.utm_campaign } : {}),
  });

  if (typeof win.gtag === 'function') {
    win.gtag('event', 'generate_lead', {
      event_category: 'pawn_lead',
      event_label: input.assetCategory,
      appraisal_mode: input.appraisalMode,
      value,
      currency: 'VND',
    });
    if (cfg?.googleAdsId && cfg.googleAdsLeadLabel) {
      win.gtag('event', 'conversion', {
        send_to: `${cfg.googleAdsId}/${cfg.googleAdsLeadLabel}`,
        value,
        currency: 'VND',
      });
    }
  }

  if (typeof win.fbq === 'function') {
    win.fbq('track', 'Lead', {
      content_category: input.assetCategory,
      content_name: input.appraisalMode,
      value,
      currency: 'VND',
    });
  }

  if (typeof win.ttq?.track === 'function') {
    win.ttq.track('SubmitForm', {
      content_type: input.assetCategory,
      value,
      currency: 'VND',
    });
  }

  if (typeof win.za?.track === 'function') {
    win.za.track('Lead', {
      category: input.assetCategory,
      value,
    });
  }
}

export function trackContactClick(input: {
  readonly channel: 'hotline' | 'zalo' | 'sms';
  readonly location?: string | undefined;
}): void {
  const win = getTrackerWindow();
  if (!win) {
    return;
  }
  const eventName =
    input.channel === 'hotline'
      ? 'click_hotline'
      : input.channel === 'zalo'
        ? 'click_zalo'
        : 'click_sms';
  const cfg = win.__thaotyAdConfig;

  pushDataLayer({
    event: eventName,
    contact_channel: input.channel,
    ...(input.location ? { click_location: input.location } : {}),
  });

  if (typeof win.gtag === 'function') {
    win.gtag('event', eventName, {
      event_category: 'contact',
      contact_channel: input.channel,
      ...(input.location ? { event_label: input.location } : {}),
    });
    if (input.channel === 'hotline' && cfg?.googleAdsId && cfg.googleAdsCallLabel) {
      win.gtag('event', 'conversion', {
        send_to: `${cfg.googleAdsId}/${cfg.googleAdsCallLabel}`,
      });
    }
    if (input.channel === 'zalo' && cfg?.googleAdsId && cfg.googleAdsZaloLabel) {
      win.gtag('event', 'conversion', {
        send_to: `${cfg.googleAdsId}/${cfg.googleAdsZaloLabel}`,
      });
    }
  }

  if (typeof win.fbq === 'function') {
    win.fbq('track', 'Contact', {
      content_category: input.channel,
    });
  }

  if (typeof win.ttq?.track === 'function') {
    win.ttq.track('Contact', {
      content_type: input.channel,
    });
  }

  if (typeof win.za?.track === 'function') {
    win.za.track('Contact', {
      channel: input.channel,
    });
  }
}

export function trackLiquidationReserved(input: {
  readonly categoryCode: string;
  readonly priceVnd?: string | undefined;
}): void {
  const win = getTrackerWindow();
  if (!win) {
    return;
  }
  const value = parseSafeVndNumber(input.priceVnd);

  pushDataLayer({
    event: 'reserve_liquidation',
    asset_category: input.categoryCode,
    value,
    currency: 'VND',
  });

  if (typeof win.gtag === 'function') {
    win.gtag('event', 'reserve_liquidation', {
      event_category: 'liquidation',
      event_label: input.categoryCode,
      value,
      currency: 'VND',
    });
  }

  if (typeof win.fbq === 'function') {
    win.fbq('track', 'Lead', {
      content_category: `LIQUIDATION_${input.categoryCode}`,
      value,
      currency: 'VND',
    });
  }

  if (typeof win.ttq?.track === 'function') {
    win.ttq.track('SubmitForm', {
      content_type: `LIQUIDATION_${input.categoryCode}`,
      value,
      currency: 'VND',
    });
  }
}
