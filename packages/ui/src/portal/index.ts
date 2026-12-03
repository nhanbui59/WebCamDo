import {
  BRAND_446,
  ContractStatus,
  LiquidationStatus,
  type AssetCategoryCode,
  type AnyAssetCategoryCode,
} from '@webcamdo/contracts';

/**
 * Cầm Đồ Thảo Ty — Retail Daylight Design System Tokens (Customer Web Portal).
 * Strictly isolated from internal POS/ERP counter workflows.
 */
export const PORTAL_THEME_TOKENS = {
  colors: {
    brandNavy: BRAND_446.palette.brandNavy,
    brandNavyDeep: '#1a1a1a',
    brandCobalt: BRAND_446.palette.brandCobalt,
    brandCobaltSoft: 'rgba(213, 179, 92, 0.08)',
    actionVermilion: BRAND_446.palette.actionVermilion,
    actionVermilionHover: BRAND_446.palette.actionVermilionHover,
    badgeAmber: BRAND_446.palette.badgeAmber,
    badgeAmberSoft: '#FEF3C7',
    zaloBlue: BRAND_446.palette.zaloBlue,
    surfaceWhite: BRAND_446.palette.surfaceWhite,
    surfacePorcelain: BRAND_446.palette.surfacePorcelain,
    borderSubtle: '#e8e0d0',
    inkPrimary: BRAND_446.palette.inkPrimary,
    inkSecondary: '#475467',
    inkMuted: '#667085',
    successEmerald: '#15803D',
    successEmeraldSoft: '#DCFCE7',
  },
  radii: {
    card: '16px',
    button: '12px',
    pill: '9999px',
  },
  shadows: {
    card: '0 8px 28px -6px rgba(0, 0, 0, 0.1)',
    elevated: '0 18px 40px -12px rgba(0, 0, 0, 0.18)',
  },
} as const;

export const PORTAL_CSS_VARS: Readonly<Record<string, string>> = {
  '--portal-brand-navy': PORTAL_THEME_TOKENS.colors.brandNavy,
  '--portal-brand-cobalt': PORTAL_THEME_TOKENS.colors.brandCobalt,
  '--portal-action-vermilion': PORTAL_THEME_TOKENS.colors.actionVermilion,
  '--portal-action-vermilion-hover': PORTAL_THEME_TOKENS.colors.actionVermilionHover,
  '--portal-badge-amber': PORTAL_THEME_TOKENS.colors.badgeAmber,
  '--portal-zalo-blue': PORTAL_THEME_TOKENS.colors.zaloBlue,
  '--portal-surface-white': PORTAL_THEME_TOKENS.colors.surfaceWhite,
  '--portal-surface-porcelain': PORTAL_THEME_TOKENS.colors.surfacePorcelain,
  '--portal-ink-primary': PORTAL_THEME_TOKENS.colors.inkPrimary,
};

export interface PortalCategoryPresentation {
  readonly code: AssetCategoryCode | string;
  readonly shortLabel: string;
  readonly fullTitle: string;
  readonly highlightTag: string;
}

/**
 * 5 Danh mục tài sản cầm cố chính tắc chuẩn hóa toàn hệ thống Cầm Đồ Thảo Ty
 */
export const CANONICAL_PORTAL_CATEGORY_CODES = [
  'CAR',
  'MOTORBIKE',
  'PHONE',
  'LAPTOP',
  'CAMERA',
] as const;

export type CanonicalPortalCategoryCode = (typeof CANONICAL_PORTAL_CATEGORY_CODES)[number];

/**
 * Siêu dữ liệu hiển thị danh mục tài sản cho Cổng thông tin khách hàng.
 * Hỗ trợ đồng thời 5 danh mục chính tắc và 6 bí danh kế thừa để bảo đảm an toàn tuyệt đối,
 * tránh 100% nguy cơ undefined runtime exception.
 */
export const PORTAL_ASSET_CATEGORY_META: Readonly<
  Record<AssetCategoryCode, PortalCategoryPresentation> &
    Record<string, PortalCategoryPresentation>
> = {
  // === 5 DANH MỤC CHÍNH TẮC CHUẨN HÓA TOÀN HỆ THỐNG ===
  CAR: {
    code: 'CAR',
    shortLabel: 'Ô tô',
    fullTitle: 'Cầm cố Ô tô & Vay Đăng ký / Cà vẹt Ô tô',
    highlightTag: 'Vẫn có xe đi — Hạn mức tới 2 tỷ — Bãi xe PCCC',
  },
  MOTORBIKE: {
    code: 'MOTORBIKE',
    shortLabel: 'Xe máy',
    fullTitle: 'Cầm Xe máy & Xe đang trả góp ngân hàng',
    highlightTag: 'Nhận xe đang trả góp ngân hàng • Xe thiếu giấy tờ',
  },
  PHONE: {
    code: 'PHONE',
    shortLabel: 'Điện thoại',
    fullTitle: 'Cầm Điện thoại iPhone & Smartphone cao cấp',
    highlightTag: 'Tủ chống ẩm điện tử — Niêm phong tem vỡ chữ ký',
  },
  LAPTOP: {
    code: 'LAPTOP',
    shortLabel: 'Laptop',
    fullTitle: 'Cầm Laptop, MacBook & Máy trạm đồ họa',
    highlightTag: 'Tủ chống ẩm & túi chống tĩnh điện chuyên dụng',
  },
  CAMERA: {
    code: 'CAMERA',
    shortLabel: 'Máy ảnh',
    fullTitle: 'Cầm Máy ảnh DSLR, Mirrorless & Lens cao cấp',
    highlightTag: 'Tủ chống ẩm kiểm soát độ ẩm 45% chuẩn quang học',
  },

  // === 6 BÍ DANH KẾ THỪA TƯƠNG THÍCH NGƯỢC (BACKWARD COMPATIBILITY) ===
  CAR_CAVET: {
    code: 'CAR_CAVET',
    shortLabel: 'Cà vẹt Ô tô',
    fullTitle: 'Vay theo Đăng ký / Cà vẹt Ô tô',
    highlightTag: 'Vẫn có xe đi — Hạn mức tới 2 tỷ',
  },
  MOTORBIKE_CAVET: {
    code: 'MOTORBIKE_CAVET',
    shortLabel: 'Cà vẹt Xe máy',
    fullTitle: 'Vay theo Đăng ký / Cà vẹt Xe máy',
    highlightTag: 'Giải ngân 15 phút — Không giữ xe',
  },
  MOTORBIKE_CUSTODY: {
    code: 'MOTORBIKE_CUSTODY',
    shortLabel: 'Cầm Xe máy',
    fullTitle: 'Cầm cố Xe máy Chính chủ',
    highlightTag: 'Kho mái che PCCC 100%',
  },
  PHONE_LAPTOP: {
    code: 'PHONE_LAPTOP',
    shortLabel: 'Điện thoại & MacBook',
    fullTitle: 'Cầm iPhone, MacBook & Laptop',
    highlightTag: 'Tủ chống ẩm niêm phong tem vỡ',
  },
  LUXURY_WATCH_GOLD: {
    code: 'LUXURY_WATCH_GOLD',
    shortLabel: 'Đồng hồ & Vàng',
    fullTitle: 'Cầm Đồng hồ Thụy Sĩ, Vàng & Trang sức',
    highlightTag: 'Két sắt chuẩn ngân hàng 2 lớp',
  },
  LUXURY_BAG: {
    code: 'LUXURY_BAG',
    shortLabel: 'Túi hiệu Authentic',
    fullTitle: 'Cầm Túi xách Hàng hiệu Authentic',
    highlightTag: 'Kiểm định Entrupy & phòng lạnh 24/7',
  },
};

/**
 * Hàm truy xuất an toàn thông tin hiển thị danh mục với giá trị dự phòng mặc định.
 * Tuyệt đối không để ứng dụng ném ngoại lệ khi gặp mã danh mục mới hoặc không xác định.
 */
export function getPortalCategoryMeta(categoryCode?: string | null): PortalCategoryPresentation {
  if (typeof categoryCode === 'string' && categoryCode.trim().length > 0) {
    const normalized = categoryCode.trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(PORTAL_ASSET_CATEGORY_META, normalized)) {
      return PORTAL_ASSET_CATEGORY_META[normalized]!;
    }
  }
  return {
    code: 'CAR',
    shortLabel: 'Tài sản',
    fullTitle: 'Cầm cố Tài sản Chính chủ',
    highlightTag: 'Định giá minh bạch — Lãi chuẩn Điều 468 BLDS',
  };
}

export interface PortalBadgeDescriptor {
  readonly label: string;
  readonly bgHex: string;
  readonly textHex: string;
}

export function getPortalLiquidationBadge(status: LiquidationStatus): PortalBadgeDescriptor {
  switch (status) {
    case LiquidationStatus.AVAILABLE:
      return {
        label: 'Sẵn sàng giao dịch',
        bgHex: '#DCFCE7',
        textHex: '#15803D',
      };
    case LiquidationStatus.RESERVED:
      return {
        label: 'Đang giữ chỗ 15p',
        bgHex: '#FEF3C7',
        textHex: '#B45309',
      };
    case LiquidationStatus.LOCKED_BY_CONTRACT:
      return {
        label: 'Đã khóa gia hạn',
        bgHex: '#EEF4FF',
        textHex: '#0F3D91',
      };
    case LiquidationStatus.SOLD:
      return {
        label: 'Đã bán',
        bgHex: '#E2E8F0',
        textHex: '#475467',
      };
    default:
      return {
        label: 'Đang cập nhật',
        bgHex: '#F4F6FA',
        textHex: '#475467',
      };
  }
}

export function getPortalCustomerContractBadge(status: ContractStatus): PortalBadgeDescriptor {
  switch (status) {
    case ContractStatus.ACTIVE:
      return { label: 'Đang hiệu lực', bgHex: '#DCFCE7', textHex: '#15803D' };
    case ContractStatus.IN_GRACE_PERIOD:
      return { label: 'Trong thời gian ân hạn', bgHex: '#FEF3C7', textHex: '#B45309' };
    case ContractStatus.OVERDUE:
    case ContractStatus.PENDING_LIQUIDATION:
      return { label: 'Cần thanh toán gia hạn ngay', bgHex: '#FEE2E2', textHex: '#B82912' };
    case ContractStatus.REDEEMED:
      return { label: 'Đã tất toán hợp đồng', bgHex: '#EEF4FF', textHex: '#0F3D91' };
    case ContractStatus.LIQUIDATED:
      return { label: 'Đã thanh lý tài sản', bgHex: '#E2E8F0', textHex: '#475467' };
    case ContractStatus.CANCELLED:
      return { label: 'Đã hủy hồ sơ', bgHex: '#E2E8F0', textHex: '#475467' };
    default:
      return { label: 'Đang xử lý hồ sơ', bgHex: '#F4F6FA', textHex: '#475467' };
  }
}
