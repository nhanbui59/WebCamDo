import {
  BRAND_446,
  CollateralCustodyState,
  ContractStatus,
  LeadStatus,
  LedgerAccountCategory,
  StaffRole,
} from '@webcamdo/contracts';

/**
 * Cầm Đồ Thảo Ty — Operational Counter POS & Headquarters ERP Design Tokens.
 * Optimized for <10-minute counter origination, SLA countdowns, vault custody & ANTT ledgering.
 */
export const POS_THEME_TOKENS = {
  colors: {
    sidebarBg: '#0B1F44',
    sidebarBorder: '#1E3A6E',
    sidebarActiveBg: BRAND_446.palette.brandCobalt,
    brandNavy: BRAND_446.palette.brandNavy,
    brandCobalt: BRAND_446.palette.brandCobalt,
    ctaVermilion: BRAND_446.palette.actionVermilion,
    ctaVermilionHover: BRAND_446.palette.actionVermilionHover,
    slaAmber: BRAND_446.palette.badgeAmber,
    canvasBg: '#F1F5F9',
    panelBg: '#FFFFFF',
    borderStrong: '#CBD5E1',
    inkPrimary: '#0F172A',
    inkSecondary: '#334155',
    inkMuted: '#64748B',
  },
  fonts: {
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
} as const;

export type PosBadgeTone = 'navy' | 'cobalt' | 'emerald' | 'amber' | 'vermilion' | 'slate';

export interface PosBadgeStyle {
  readonly label: string;
  readonly tone: PosBadgeTone;
  readonly bgHex: string;
  readonly textHex: string;
  readonly borderHex: string;
}

export function getContractStatusBadge(status: ContractStatus): PosBadgeStyle {
  switch (status) {
    case ContractStatus.ACTIVE:
      return {
        label: 'Đang hiệu lực',
        tone: 'emerald',
        bgHex: '#DCFCE7',
        textHex: '#166534',
        borderHex: '#86EFAC',
      };
    case ContractStatus.IN_GRACE_PERIOD:
      return {
        label: 'Đang ân hạn',
        tone: 'amber',
        bgHex: '#FEF3C7',
        textHex: '#92400E',
        borderHex: '#FCD34D',
      };
    case ContractStatus.OVERDUE:
      return {
        label: 'Quá hạn',
        tone: 'vermilion',
        bgHex: '#FEE2E2',
        textHex: '#991B1B',
        borderHex: '#FCA5A5',
      };
    case ContractStatus.PENDING_LIQUIDATION:
      return {
        label: 'Chờ thanh lý',
        tone: 'vermilion',
        bgHex: '#FFEDD5',
        textHex: '#9A3412',
        borderHex: '#FDBA74',
      };
    case ContractStatus.LIQUIDATING:
      return {
        label: 'Đang thanh lý',
        tone: 'vermilion',
        bgHex: '#FEE2E2',
        textHex: '#991B1B',
        borderHex: '#FCA5A5',
      };
    case ContractStatus.REDEEMED:
      return {
        label: 'Đã tất toán',
        tone: 'navy',
        bgHex: '#E0E7FF',
        textHex: '#0F3D91',
        borderHex: '#A5B4FC',
      };
    case ContractStatus.LIQUIDATED:
      return {
        label: 'Đã thanh lý',
        tone: 'slate',
        bgHex: '#E2E8F0',
        textHex: '#334155',
        borderHex: '#CBD5E1',
      };
    case ContractStatus.DRAFT:
      return {
        label: 'Bản nháp',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#475569',
        borderHex: '#CBD5E1',
      };
    case ContractStatus.PENDING_APPROVAL:
      return {
        label: 'Chờ phê duyệt',
        tone: 'cobalt',
        bgHex: '#DBEAFE',
        textHex: '#1E40AF',
        borderHex: '#93C5FD',
      };
    case ContractStatus.APPROVED_AWAITING_DISBURSEMENT:
      return {
        label: 'Chờ giải ngân',
        tone: 'cobalt',
        bgHex: '#DBEAFE',
        textHex: '#1E40AF',
        borderHex: '#93C5FD',
      };
    case ContractStatus.CANCELLED:
      return {
        label: 'Đã hủy hồ sơ',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#64748B',
        borderHex: '#CBD5E1',
      };
    default:
      return {
        label: 'Không xác định',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#475569',
        borderHex: '#CBD5E1',
      };
  }
}

export function isPreDisbursementContractStatus(status: ContractStatus): boolean {
  return (
    status === ContractStatus.DRAFT ||
    status === ContractStatus.PENDING_APPROVAL ||
    status === ContractStatus.APPROVED_AWAITING_DISBURSEMENT
  );
}

export function isClosedContractStatus(status: ContractStatus): boolean {
  return (
    status === ContractStatus.REDEEMED ||
    status === ContractStatus.LIQUIDATED ||
    status === ContractStatus.CANCELLED
  );
}

export function isInTermContractStatus(status: ContractStatus): boolean {
  return (
    status === ContractStatus.ACTIVE ||
    status === ContractStatus.IN_GRACE_PERIOD
  );
}

export function isRiskContractStatus(status: ContractStatus): boolean {
  return (
    status === ContractStatus.OVERDUE ||
    status === ContractStatus.PENDING_LIQUIDATION ||
    status === ContractStatus.LIQUIDATING
  );
}

export function isDisbursedOpenContractStatus(status: ContractStatus): boolean {
  return isInTermContractStatus(status) || isRiskContractStatus(status);
}

export function isSettleableContractStatus(status: ContractStatus): boolean {
  return (
    status === ContractStatus.ACTIVE ||
    status === ContractStatus.IN_GRACE_PERIOD ||
    status === ContractStatus.OVERDUE ||
    status === ContractStatus.PENDING_LIQUIDATION
  );
}

export function getCustodyStateBadge(state: CollateralCustodyState): PosBadgeStyle {
  switch (state) {
    case CollateralCustodyState.SEALED_AT_BRANCH_VAULT:
      return {
        label: 'Niêm phong Két PGD',
        tone: 'emerald',
        bgHex: '#DCFCE7',
        textHex: '#166534',
        borderHex: '#86EFAC',
      };
    case CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET:
      return {
        label: 'Lưu Cà vẹt (Khách đi xe)',
        tone: 'cobalt',
        bgHex: '#DBEAFE',
        textHex: '#1E40AF',
        borderHex: '#93C5FD',
      };
    case CollateralCustodyState.STORED_AT_CENTRAL_VAULT:
      return {
        label: 'Kho Trung tâm HO',
        tone: 'navy',
        bgHex: '#E0E7FF',
        textHex: '#0F3D91',
        borderHex: '#A5B4FC',
      };
    case CollateralCustodyState.IN_TRANSIT_TO_CENTRAL:
    case CollateralCustodyState.IN_TRANSIT_TO_BRANCH:
      return {
        label: 'Đang điều chuyển kho',
        tone: 'amber',
        bgHex: '#FEF3C7',
        textHex: '#92400E',
        borderHex: '#FCD34D',
      };
    case CollateralCustodyState.RELEASED_TO_CUSTOMER:
      return {
        label: 'Đã bàn giao khách',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#334155',
        borderHex: '#CBD5E1',
      };
    case CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION:
      return {
        label: 'Chuyển Kho Thanh lý',
        tone: 'vermilion',
        bgHex: '#FEE2E2',
        textHex: '#991B1B',
        borderHex: '#FCA5A5',
      };
    case CollateralCustodyState.REGISTERED:
      return {
        label: 'Mới tiếp nhận',
        tone: 'amber',
        bgHex: '#FEF3C7',
        textHex: '#92400E',
        borderHex: '#FCD34D',
      };
    default:
      return {
        label: 'Chờ kiểm tra kho',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#475569',
        borderHex: '#CBD5E1',
      };
  }
}

export function getLeadStatusBadge(status: LeadStatus): PosBadgeStyle {
  switch (status) {
    case LeadStatus.NEW:
      return {
        label: 'Mới tiếp nhận',
        tone: 'vermilion',
        bgHex: '#FEE2E2',
        textHex: '#991B1B',
        borderHex: '#FCA5A5',
      };
    case LeadStatus.CLAIMED:
      return {
        label: 'Đang thẩm định',
        tone: 'amber',
        bgHex: '#FEF3C7',
        textHex: '#92400E',
        borderHex: '#FCD34D',
      };
    case LeadStatus.CONVERTED:
      return {
        label: 'Đã lập HĐ',
        tone: 'emerald',
        bgHex: '#DCFCE7',
        textHex: '#166534',
        borderHex: '#86EFAC',
      };
    case LeadStatus.EXPIRED:
      return {
        label: 'Quá hạn SLA',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#64748B',
        borderHex: '#CBD5E1',
      };
    default:
      return {
        label: 'Không xác định',
        tone: 'slate',
        bgHex: '#F1F5F9',
        textHex: '#475569',
        borderHex: '#CBD5E1',
      };
  }
}

export const STAFF_ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  TELLER: 'Giao dịch viên',
  APPRAISER: 'Thẩm định viên',
  BRANCH_MANAGER: 'Cửa hàng trưởng',
  CENTRAL_VAULT_KEEPER: 'Thủ kho Trung tâm',
  COLLECTION_OFFICER: 'Chuyên viên Nhắc phí',
  HO_ACCOUNTANT: 'Kế toán Hội sở',
  REGIONAL_DIRECTOR: 'Giám đốc Vùng',
  SUPER_ADMIN: 'Quản trị Hệ thống',
};

export const LEDGER_ACCOUNT_LABELS: Readonly<Record<LedgerAccountCategory, string>> = {
  '1111_BRANCH_CASH': 'TK 1111 — Quỹ tiền mặt PGD',
  '1121_HO_BANK_VIETQR': 'TK 1121 — Ngân hàng Hội sở (VietQR)',
  '1311_PRINCIPAL_RECEIVABLE': 'TK 1311 — Dư nợ gốc cầm cố',
  '1361_INTERBRANCH_CLEARING': 'TK 1361 — Phải thu nội bộ liên PGD',
  '3388_CUSTOMER_OVERPAYMENT': 'TK 3388 — Tiền thừa chờ hoàn khách',
  '5151_STATUTORY_INTEREST': 'TK 5151 — Doanh thu lãi trong hạn (≤20%/năm)',
  '5113_APPRAISAL_FEE': 'TK 5113 — Phí thẩm định tài sản',
  '5114_STORAGE_FEE': 'TK 5114 — Phí bảo quản kho két & PCCC',
  '7111_OVERDUE_PENALTY': 'TK 7111 — Lãi quá hạn (150% BLDS)',
  '7112_LIQUIDATION_PROCEEDS': 'TK 7112 — Thu tiền bán thanh lý tài sản',
};
