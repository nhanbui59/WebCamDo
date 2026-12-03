import type { VndString } from '../enums/domain-enums';

/**
 * Canonical Cầm Đồ Thảo Ty Brand Identity, Contact Channels, Doorstep SLA & Sovereign Royal Navy Palette.
 */
export const BRAND_446 = {
  brandName: 'Cầm Đồ Thảo Ty',
  legalEntity: 'Cầm Đồ Thảo Ty — Dịch vụ Cầm cố Tài chính Uy Tín TP.HCM',
  hotlinePrimary: '0788 313 579',
  hotlineTelHref: 'tel:0788313579',
  zaloUrl: 'https://zalo.me/0788313579',
  cskhSecondary: '0788 313 579',
  cskhTelHref: 'tel:0788313579',
  smsHref: 'sms:0788313579',
  headquartersAddress: '446 Bà Hạt, Diên Hồng, Hồ Chí Minh',
  serviceAreaSummary:
    '446 Bà Hạt, Diên Hồng, Hồ Chí Minh • Hỗ trợ thẩm định tận nơi các quận TP.HCM',
  doorstepMinLoanVnd: '15000000' as VndString,
  doorstepMaxRadiusKm: 10,
  palette: {
    brandNavy: '#1a1a1a',
    brandCobalt: '#D5B35C',
    actionVermilion: '#C2342B',
    actionVermilionHover: '#A62820',
    badgeAmber: '#D5B35C',
    zaloBlue: '#0068FF',
    surfaceWhite: '#FFFFFF',
    surfacePorcelain: '#F5E6C8',
    inkPrimary: '#1a1a1a',
  },
} as const;

export type Brand446Config = typeof BRAND_446;
export type Brand446Palette = typeof BRAND_446.palette;
