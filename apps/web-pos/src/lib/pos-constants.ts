import {
  AppraisalMode,
  AssetCategoryCode,
  BRAND_446,
  BranchCityCode,
  CANONICAL_ASSET_CATEGORIES,
  CollateralCustodyState,
  ContractStatus,
  DisbursementChannel,
  LeadStatus,
  LedgerAccountCategory,
  PaymentChannel,
  StaffRole,
  normalizeAssetCategory,
  type AnttDk13RowDto,
  type BranchLocationDto,
  type CanonicalAssetCategoryCode,
  type LeadRecordDto,
  type LedgerEntryDto,
  type PawnContractDetailDto,
  type PosDashboardSummaryDto,
} from '@webcamdo/contracts';
import {
  VndMoney,
  calculatePeriodCharges,
  resolveProductPolicy,
  type VnLocalDate,
} from '@webcamdo/financial-engine';

export interface StaffOperatorProfile {
  readonly id: string;
  readonly fullName: string;
  readonly staffCode: string;
  readonly role: StaffRole;
  readonly defaultBranchId: string;
  readonly accessibleBranchIds: readonly string[];
}

export const ALL_POS_BRANCH_IDS = [
  'BR-HCM-Q10',
] as const;

export const FALLBACK_BRANCHES: readonly BranchLocationDto[] = [
  {
    id: 'BR-HCM-Q10',
    code: 'THAOTY-HCM-01',
    cityCode: BranchCityCode.HCM,
    cityName: 'TP. Hồ Chí Minh',
    districtName: 'Diên Hồng',
    name: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    address: BRAND_446.headquartersAddress,
    phone: BRAND_446.hotlinePrimary,
    openHours: '08:00 - 21:00 (T2 - CN)',
    capabilities: [
      'Két sắt Chống cháy S1',
      'Bãi giữ xe PCCC',
      'Hỗ trợ thẩm định tận nơi các quận TP.HCM',
    ],
    supportsDoorstep: true,
  },
] as const;

export interface AssetCategoryMeta {
  readonly code: AssetCategoryCode;
  readonly label: string;
  readonly shortLabel: string;
  readonly defaultCustody: CollateralCustodyState;
  readonly defaultVaultBayPrefix: string;
  readonly serialLabel: string;
  readonly odoLabel: string;
  readonly sampleModel: string;
  readonly sampleSerial: string;
  readonly sampleOdo: string;
  readonly defaultPrincipalVnd: string;
  readonly quickPrincipalOptionsVnd: readonly string[];
}

export const ASSET_CATEGORY_META: Readonly<
  Record<AssetCategoryCode, AssetCategoryMeta> &
    Record<string, AssetCategoryMeta>
> = {
  // ── Canonical 5 Categories ───────────────────────────────────────────
  [AssetCategoryCode.CAR]: {
    code: AssetCategoryCode.CAR,
    label: 'Cầm cố Ô tô (Đăng ký / Cà vẹt & Giữ xe bãi PCCC)',
    shortLabel: 'Ô tô',
    defaultCustody: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    defaultVaultBayPrefix: 'KÉT-OTO-A02',
    serialLabel: 'Biển kiểm soát, Số khung (VIN) & Số đăng kiểm',
    odoLabel: 'ODO thực tế & Tình trạng Đăng ký / Bảo hiểm',
    sampleModel: 'Mazda CX-5 2.0L Premium 2023 Trắng Ngọc Trai',
    sampleSerial: '51K-844.46 / VIN: MM6KF2W7AP0109446',
    sampleOdo: '18.400 km — Đăng ký gốc chính chủ + Bảo hiểm thân vỏ còn hạn',
    defaultPrincipalVnd: '175000000',
    quickPrincipalOptionsVnd: ['80000000', '150000000', '250000000', '400000000'],
  },
  [AssetCategoryCode.MOTORBIKE]: {
    code: AssetCategoryCode.MOTORBIKE,
    label: 'Cầm cố Xe máy (Cà vẹt hoặc Lưu bãi PCCC)',
    shortLabel: 'Xe máy',
    defaultCustody: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    defaultVaultBayPrefix: 'BÃI-PCCC-B04',
    serialLabel: 'Biển kiểm soát & Số khung / Số máy',
    odoLabel: 'Chốt ODO & Tình trạng Cà vẹt / Khóa Smartkey',
    sampleModel: 'Honda SH 160i ABS 2024 Đen Nhám',
    sampleSerial: '59-T2 684.46 / SK: RLHJF8204RZ108446',
    sampleOdo: '4.820 km — Cà vẹt gốc chính chủ, xe nguyên bản',
    defaultPrincipalVnd: '25000000',
    quickPrincipalOptionsVnd: ['10000000', '20000000', '35000000', '50000000'],
  },
  [AssetCategoryCode.PHONE]: {
    code: AssetCategoryCode.PHONE,
    label: 'Cầm cố Điện thoại (iPhone / Android)',
    shortLabel: 'Điện thoại',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-PHONE-P01',
    serialLabel: 'IMEI 1 / IMEI 2 & Serial thiết bị',
    odoLabel: 'Tình trạng Pin (%), iCloud / MDM & Ngoại hình',
    sampleModel: 'iPhone 15 Pro Max 256GB Titan Tự Nhiên',
    sampleSerial: 'IMEI: 356844609124461 / SN: H2LX446YP0',
    sampleOdo: 'Pin 98%, Đã thoát iCloud & Find My, máy nguyên bản 100%',
    defaultPrincipalVnd: '18000000',
    quickPrincipalOptionsVnd: ['5000000', '12000000', '18000000', '28000000'],
  },
  [AssetCategoryCode.LAPTOP]: {
    code: AssetCategoryCode.LAPTOP,
    label: 'Cầm cố Laptop (MacBook / Gaming / ThinkPad)',
    shortLabel: 'Laptop',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-LAP-L01',
    serialLabel: 'Serial Number hãng (Service Tag)',
    odoLabel: 'Chu kỳ sạc / Pin (%), MDM / Firmware Lock & Ngoại hình',
    sampleModel: 'MacBook Pro 14" M3 Pro 18GB/512GB Space Black',
    sampleSerial: 'SN: C02Y4468Q6L4 (Chính hãng VN/A)',
    sampleOdo: 'Pin 99% (14 chu kỳ), Đã thoát iCloud/MDM sạch 100%',
    defaultPrincipalVnd: '28000000',
    quickPrincipalOptionsVnd: ['10000000', '18000000', '28000000', '45000000'],
  },
  [AssetCategoryCode.CAMERA]: {
    code: AssetCategoryCode.CAMERA,
    label: 'Cầm cố Máy ảnh & Ống kính (Sony / Canon / Nikon / Leica)',
    shortLabel: 'Máy ảnh',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-CAM-C01',
    serialLabel: 'Serial Body / Serial Lens đi kèm',
    odoLabel: 'Số shot chụp (Shutter count), Cảm biến & Tình trạng nấm mốc',
    sampleModel: 'Sony Alpha A7 IV (ILCE-7M4) + Lens FE 24-70mm F2.8 GM II',
    sampleSerial: 'Body SN: 3844612 / Lens SN: 1844690',
    sampleOdo: '4.200 shots, Cảm biến sạch không bụi mốc, cáp pin sạc zin',
    defaultPrincipalVnd: '35000000',
    quickPrincipalOptionsVnd: ['15000000', '25000000', '35000000', '60000000'],
  },

  // ── Backward-Compatibility Legacy Keys ───────────────────────────────
  [AssetCategoryCode.MOTORBIKE_CAVET]: {
    code: AssetCategoryCode.MOTORBIKE_CAVET,
    label: 'Cà vẹt Xe máy (Khách giữ xe đi lại)',
    shortLabel: 'Cà vẹt Xe máy',
    defaultCustody: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    defaultVaultBayPrefix: 'BÃI-PCCC-B04',
    serialLabel: 'Biển kiểm soát & Số khung / Số máy',
    odoLabel: 'ODO hiện tại & Tình trạng Cà vẹt bản gốc',
    sampleModel: 'Honda SH 160i ABS 2024 Đen Nhám',
    sampleSerial: '59-T2 684.46 / SK: RLHJF8204RZ108446',
    sampleOdo: '4.820 km — Cà vẹt gốc chính chủ, xe nguyên bản',
    defaultPrincipalVnd: '25000000',
    quickPrincipalOptionsVnd: ['10000000', '15000000', '25000000', '40000000'],
  },
  [AssetCategoryCode.CAR_CAVET]: {
    code: AssetCategoryCode.CAR_CAVET,
    label: 'Cà vẹt Ô tô (Khách giữ xe lưu thông)',
    shortLabel: 'Cà vẹt Ô tô',
    defaultCustody: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    defaultVaultBayPrefix: 'KÉT-OTO-A02',
    serialLabel: 'Biển số, Số khung (VIN) & Số đăng kiểm',
    odoLabel: 'ODO thực tế & Hiệu lực Đăng kiểm / Bảo hiểm',
    sampleModel: 'Mazda CX-5 2.0L Premium 2023 Trắng',
    sampleSerial: '51K-844.46 / VIN: MM6KF2W7AP0109446',
    sampleOdo: '18.400 km — Đăng ký gốc + Bảo hiểm thân vỏ còn hạn',
    defaultPrincipalVnd: '175000000',
    quickPrincipalOptionsVnd: ['80000000', '150000000', '250000000', '400000000'],
  },
  [AssetCategoryCode.MOTORBIKE_CUSTODY]: {
    code: AssetCategoryCode.MOTORBIKE_CUSTODY,
    label: 'Xe máy nguyên chiếc (Niêm phong kho PCCC)',
    shortLabel: 'Xe máy lưu kho',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'BÃI-PCCC-B04',
    serialLabel: 'Biển kiểm soát & Số khung / Số máy',
    odoLabel: 'Chốt ODO niêm phong & Ngoại hình / Chìa Smartkey',
    sampleModel: 'Honda AirBlade 160 Đặc Biệt 2024 Xanh Xám',
    sampleSerial: '59-P3 446.88 / SK: RLHKF4100PZ004461',
    sampleOdo: '6.150 km — Niêm phong bình xăng & ODO, giao 2 remote',
    defaultPrincipalVnd: '30000000',
    quickPrincipalOptionsVnd: ['12000000', '20000000', '30000000', '50000000'],
  },
  [AssetCategoryCode.PHONE_LAPTOP]: {
    code: AssetCategoryCode.PHONE_LAPTOP,
    label: 'iPhone / MacBook / Laptop (Tủ chống ẩm)',
    shortLabel: 'Điện thoại / Laptop',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-PHONE-P01',
    serialLabel: 'IMEI / Serial Number hãng',
    odoLabel: 'Tình trạng Pin (%) / Chu kỳ sạc & Thoát iCloud',
    sampleModel: 'MacBook Pro 14" M3 Pro 18GB/512GB Space Black',
    sampleSerial: 'SN: C02Y4468Q6L4 (Chính hãng VN/A)',
    sampleOdo: 'Pin 99% (14 chu kỳ), Đã thoát iCloud/MDM sạch 100%',
    defaultPrincipalVnd: '28000000',
    quickPrincipalOptionsVnd: ['8000000', '15000000', '28000000', '45000000'],
  },
  [AssetCategoryCode.LUXURY_WATCH_GOLD]: {
    code: AssetCategoryCode.LUXURY_WATCH_GOLD,
    label: 'Đồng hồ Thụy Sĩ / Vàng & Kim cương (Két S1)',
    shortLabel: 'Đồng hồ / Vàng',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-CAM-C01',
    serialLabel: 'Ref. Number / Serial máy / Mã kiểm định GIA-SJC',
    odoLabel: 'Hộp sổ thẻ BHTC & Kết quả đo sai số Timegrapher',
    sampleModel: 'Rolex Datejust 41mm Ref. 126334 Mặt Xanh Jubilee',
    sampleSerial: 'Ref 126334 / Serial 78X9446W (Date 2023)',
    sampleOdo: 'Fullbox hộp sổ thẻ NFC gốc, sai số +1s/ngày',
    defaultPrincipalVnd: '195000000',
    quickPrincipalOptionsVnd: ['50000000', '120000000', '195000000', '350000000'],
  },
  [AssetCategoryCode.LUXURY_BAG]: {
    code: AssetCategoryCode.LUXURY_BAG,
    label: 'Túi hiệu Hermès / Chanel / LV (Phòng lạnh)',
    shortLabel: 'Túi hiệu Luxury',
    defaultCustody: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    defaultVaultBayPrefix: 'TỦ-ẨM-CAM-C01',
    serialLabel: 'Microchip / Datecode & Mã chứng thư Entrupy',
    odoLabel: 'Độ mới da, Phần cứng & Phụ kiện đi kèm',
    sampleModel: 'Chanel Classic Medium Caviar Gold Hardware',
    sampleSerial: 'Chip E8K44692 / Entrupy Cert #ENT-446-991',
    sampleOdo: 'Độ mới 98%, góc túi nguyên zin, đủ Dustbag + Hộp + Bill',
    defaultPrincipalVnd: '95000000',
    quickPrincipalOptionsVnd: ['30000000', '60000000', '95000000', '160000000'],
  },
};

/**
 * Canonical 5 Asset Categories list for POS Counter UI buttons and selectors.
 * Strictly guarantees exactly 5 items in canonical order.
 */
export const ASSET_CATEGORY_LIST: readonly AssetCategoryMeta[] = [
  ASSET_CATEGORY_META[AssetCategoryCode.CAR],
  ASSET_CATEGORY_META[AssetCategoryCode.MOTORBIKE],
  ASSET_CATEGORY_META[AssetCategoryCode.PHONE],
  ASSET_CATEGORY_META[AssetCategoryCode.LAPTOP],
  ASSET_CATEGORY_META[AssetCategoryCode.CAMERA],
];

export function getAssetCategoryLabel(code: string): string {
  const direct = (ASSET_CATEGORY_META as Record<string, AssetCategoryMeta>)[code];
  if (direct) {
    return direct.shortLabel;
  }
  const normalized = normalizeAssetCategory(code);
  const normMeta = (ASSET_CATEGORY_META as Record<string, AssetCategoryMeta>)[normalized];
  if (normMeta) {
    return normMeta.shortLabel;
  }
  switch (code) {
    case 'CAR':
    case 'CAR_CAVET':
      return 'Ô tô';
    case 'MOTORBIKE':
    case 'MOTORBIKE_CAVET':
    case 'MOTORBIKE_CUSTODY':
      return 'Xe máy';
    case 'PHONE':
      return 'Điện thoại';
    case 'LAPTOP':
      return 'Laptop';
    case 'PHONE_LAPTOP':
      return 'Điện thoại / Laptop';
    case 'CAMERA':
      return 'Máy ảnh';
    case 'LUXURY_WATCH_GOLD':
      return 'Đồng hồ / Vàng';
    case 'LUXURY_BAG':
      return 'Túi hiệu';
    default:
      return code;
  }
}

export const DISBURSEMENT_CHANNEL_LABELS: Readonly<Record<DisbursementChannel, string>> = {
  [DisbursementChannel.BRANCH_CASH]: 'Tiền mặt tại Quầy (TK 1111)',
  [DisbursementChannel.BANK_TRANSFER]: 'Chuyển khoản Napas (TK 1121)',
};

export const PAYMENT_CHANNEL_LABELS: Readonly<Record<string, string>> = {
  [PaymentChannel.BRANCH_CASH]: 'Tiền mặt tại Quầy (1111)',
  [PaymentChannel.VIETQR_TRANSFER]: 'VietQR Tự động (1121)',
  [PaymentChannel.BANK_TRANSFER]: 'Chuyển khoản NH (1121)',
};

export function formatDateVn(dateValue: string): string {
  const trimmed = dateValue.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return trimmed;
}

export function normalizeToVnIsoDate(dateValue: string, fallbackVn: VnLocalDate): VnLocalDate {
  const trimmed = dateValue.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed as VnLocalDate;
  }
  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[2]}-${slashMatch[1]}` as VnLocalDate;
  }
  return fallbackVn;
}

export const SEAL_PREFIX_BY_CATEGORY: Readonly<Record<string, string>> = {
  // Standardized 5 Categories
  CAR: 'OTO',
  MOTORBIKE: 'XM',
  PHONE: 'PHONE',
  LAPTOP: 'LAP',
  CAMERA: 'CAM',

  // Backward-compatibility aliases
  CAR_CAVET: 'OTO',
  MOTORBIKE_CAVET: 'XM',
  MOTORBIKE_CUSTODY: 'XM',
  PHONE_LAPTOP: 'PHONE',
  LUXURY_WATCH_GOLD: 'CAM',
  LUXURY_BAG: 'CAM',
};

export function getSealPrefix(categoryCode: string): string {
  if (categoryCode in SEAL_PREFIX_BY_CATEGORY) {
    return SEAL_PREFIX_BY_CATEGORY[categoryCode]!;
  }
  const normalized = normalizeAssetCategory(categoryCode);
  return SEAL_PREFIX_BY_CATEGORY[normalized] ?? 'XM';
}

export function getInitialSealBarcode(categoryCode: string): string {
  return `#SEAL-446-${getSealPrefix(categoryCode)}-8809`;
}

export function generateSealBarcode(categoryCode: string): string {
  const prefix = getSealPrefix(categoryCode);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `#SEAL-446-${prefix}-${rand}`;
}

export const VAULT_BAY_PREFIX_BY_CATEGORY: Readonly<Record<string, string>> = {
  // Standardized 5 Categories
  CAR: 'KÉT-OTO-A02',
  MOTORBIKE: 'BÃI-PCCC-B04',
  PHONE: 'TỦ-ẨM-PHONE-P01',
  LAPTOP: 'TỦ-ẨM-LAP-L01',
  CAMERA: 'TỦ-ẨM-CAM-C01',

  // Backward-compatibility aliases
  CAR_CAVET: 'KÉT-OTO-A02',
  MOTORBIKE_CAVET: 'BÃI-PCCC-B04',
  MOTORBIKE_CUSTODY: 'BÃI-PCCC-B04',
  PHONE_LAPTOP: 'TỦ-ẨM-PHONE-P01',
  LUXURY_WATCH_GOLD: 'TỦ-ẨM-CAM-C01',
  LUXURY_BAG: 'TỦ-ẨM-CAM-C01',
};

export function generateVaultBayCode(categoryCode: string): string {
  if (categoryCode in VAULT_BAY_PREFIX_BY_CATEGORY) {
    return VAULT_BAY_PREFIX_BY_CATEGORY[categoryCode]!;
  }
  const normalized = normalizeAssetCategory(categoryCode);
  if (normalized in VAULT_BAY_PREFIX_BY_CATEGORY) {
    return VAULT_BAY_PREFIX_BY_CATEGORY[normalized]!;
  }
  if (Object.prototype.hasOwnProperty.call(ASSET_CATEGORY_META, categoryCode)) {
    return (ASSET_CATEGORY_META as Record<string, AssetCategoryMeta>)[categoryCode]!.defaultVaultBayPrefix;
  }
  return 'BÃI-PCCC-B01';
}

export const CATEGORY_MAX_LOAN_VND: Readonly<Record<string, bigint>> = {
  CAR: 2_000_000_000n,
  MOTORBIKE: 150_000_000n,
  PHONE: 50_000_000n,
  LAPTOP: 80_000_000n,
  CAMERA: 100_000_000n,

  // Backward-compatibility aliases
  CAR_CAVET: 2_000_000_000n,
  MOTORBIKE_CAVET: 150_000_000n,
  MOTORBIKE_CUSTODY: 150_000_000n,
  PHONE_LAPTOP: 120_000_000n,
  LUXURY_WATCH_GOLD: 1_500_000_000n,
  LUXURY_BAG: 500_000_000n,
};

export function compute150PercentInsuranceVnd(principalVnd: string): VndMoney {
  try {
    return VndMoney.of(principalVnd).multiplyRatioHalfUp(150n, 100n);
  } catch {
    return VndMoney.ZERO;
  }
}

/* ============================================================================
 * Deterministic Build-Time / Offline Fallback Dataset (100% Brand 446 + BigInt)
 * Used ONLY when http://localhost:4000/api/v1 is unreachable (e.g. `next build`).
 * ============================================================================ */

function buildFallbackContract(params: {
  id: string;
  contractCode: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerCccdMasked: string;
  customerAddress: string;
  productCode: AssetCategoryCode;
  principalVnd: string;
  disbursementChannel: DisbursementChannel;
  status: ContractStatus;
  custodyState: CollateralCustodyState;
  collateralDescription: string;
  serialOrChassis: string;
  odoOrCondition: string;
  sealBarcode: string;
  vaultBayCode: string;
  nextDueDateVn: string;
  liquidationLocked: boolean;
  createdAtIso: string;
}): PawnContractDetailDto {
  const policy = resolveProductPolicy(params.productCode);
  const charges = calculatePeriodCharges(
    VndMoney.of(params.principalVnd),
    policy.cycleDays,
    policy,
  );
  const monthlyFee = charges.appraisalFee.add(charges.storageFee);
  return {
    ...params,
    policySnapshot: policy,
    monthlyInterestVnd: charges.statutoryInterest.toString(),
    monthlyFeeVnd: monthlyFee.toString(),
  };
}

export const FALLBACK_CONTRACTS: readonly PawnContractDetailDto[] = [
  buildFallbackContract({
    id: 'ctr-446-8801',
    contractCode: 'HD-446-8801',
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    customerName: 'Nguyễn Hoàng Phúc',
    customerPhone: '0909886868',
    customerCccdMasked: '079091***446',
    customerAddress: '214 Sư Vạn Hạnh, Diên Hồng, TP.HCM',
    productCode: AssetCategoryCode.CAR,
    principalVnd: '175000000',
    disbursementChannel: DisbursementChannel.BANK_TRANSFER,
    status: ContractStatus.ACTIVE,
    custodyState: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    collateralDescription: 'Mazda CX-5 2.0L Premium 2023 Trắng Ngọc Trai',
    serialOrChassis: '51K-844.46 / VIN: MM6KF2W7AP0109446',
    odoOrCondition: '18.400 km — Lưu Cà vẹt bản gốc, xe khách đang lưu thông',
    sealBarcode: '#SEAL-446-OTO-8801',
    vaultBayCode: 'KÉT-OTO-A02',
    nextDueDateVn: '2026-12-03',
    liquidationLocked: true,
    createdAtIso: '2026-11-03T08:30:00.000Z',
  }),
  buildFallbackContract({
    id: 'ctr-446-8802',
    contractCode: 'HD-446-8802',
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    customerName: 'Đặng Minh Thư',
    customerPhone: '0938776446',
    customerCccdMasked: '079195***209',
    customerAddress: '88 Cao Thắng, Phường 4, Quận 3, TP.HCM',
    productCode: AssetCategoryCode.LAPTOP,
    principalVnd: '28000000',
    disbursementChannel: DisbursementChannel.BRANCH_CASH,
    status: ContractStatus.PENDING_LIQUIDATION,
    custodyState: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    collateralDescription: 'MacBook Pro 14" M3 Pro 18GB/512GB Space Black',
    serialOrChassis: 'SN: C02Y4468Q6L4 — Chính hãng VN/A',
    odoOrCondition: 'Pin 99% (14 chu kỳ), Đã thoát iCloud sạch, niêm phong túi chống ẩm',
    sealBarcode: '#SEAL-446-LAP-8802',
    vaultBayCode: 'TỦ-ẨM-LAP-L01',
    nextDueDateVn: '2026-10-25',
    liquidationLocked: false,
    createdAtIso: '2026-09-25T09:45:00.000Z',
  }),
  buildFallbackContract({
    id: 'ctr-446-8803',
    contractCode: 'HD-446-8803',
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    customerName: 'Lý Quốc Khánh',
    customerPhone: '0918339977',
    customerCccdMasked: '079088***912',
    customerAddress: '412 Phan Huy Ích, TP.HCM',
    productCode: AssetCategoryCode.MOTORBIKE,
    principalVnd: '32000000',
    disbursementChannel: DisbursementChannel.BRANCH_CASH,
    status: ContractStatus.ACTIVE,
    custodyState: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    collateralDescription: 'Honda SH 150i CBS 2022 Trắng Đen',
    serialOrChassis: '59-G2 991.18 / SK: RLHJF8102NZ044612',
    odoOrCondition: '11.240 km — Chốt ODO & bình xăng an toàn PCCC, giao 2 remote',
    sealBarcode: '#SEAL-446-XM-8803',
    vaultBayCode: 'BÃI-PCCC-B04',
    nextDueDateVn: '2026-12-02',
    liquidationLocked: false,
    createdAtIso: '2026-11-02T10:15:00.000Z',
  }),
  buildFallbackContract({
    id: 'ctr-446-8804',
    contractCode: 'HD-446-8804',
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    customerName: 'Trần Gia Hân',
    customerPhone: '0908446112',
    customerCccdMasked: '079198***554',
    customerAddress: '120 Điện Biên Phủ, TP.HCM',
    productCode: AssetCategoryCode.PHONE,
    principalVnd: '18000000',
    disbursementChannel: DisbursementChannel.BRANCH_CASH,
    status: ContractStatus.ACTIVE,
    custodyState: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    collateralDescription: 'iPhone 15 Pro Max 256GB Titan Tự Nhiên',
    serialOrChassis: 'IMEI: 356844609124461 / SN: H2LX446YP0',
    odoOrCondition: 'Pin 98%, Đã thoát iCloud & Find My, máy nguyên bản',
    sealBarcode: '#SEAL-446-PHONE-8804',
    vaultBayCode: 'TỦ-ẨM-PHONE-P01',
    nextDueDateVn: '2026-12-05',
    liquidationLocked: false,
    createdAtIso: '2026-11-05T14:20:00.000Z',
  }),
  buildFallbackContract({
    id: 'ctr-446-8805',
    contractCode: 'HD-446-8805',
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    customerName: 'Hoàng Văn Thái',
    customerPhone: '0912446789',
    customerCccdMasked: '079095***338',
    customerAddress: '285 Cách Mạng Tháng 8, TP.HCM',
    productCode: AssetCategoryCode.CAMERA,
    principalVnd: '35000000',
    disbursementChannel: DisbursementChannel.BANK_TRANSFER,
    status: ContractStatus.ACTIVE,
    custodyState: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    collateralDescription: 'Sony Alpha A7 IV + Lens FE 24-70mm F2.8 GM II',
    serialOrChassis: 'Body SN: 3844612 / Lens SN: 1844690',
    odoOrCondition: '4.200 shots, Cảm biến sạch không mốc rễ, fullbox phụ kiện',
    sealBarcode: '#SEAL-446-CAM-8805',
    vaultBayCode: 'TỦ-ẨM-CAM-C01',
    nextDueDateVn: '2026-12-08',
    liquidationLocked: false,
    createdAtIso: '2026-11-08T11:00:00.000Z',
  }),
];

export const FALLBACK_LEADS: readonly LeadRecordDto[] = [
  {
    id: 'lead-446-9012',
    ticketCode: '#446-9012',
    customerName: 'Võ Thành Đạt',
    phone: '0903668446',
    assetCategory: AssetCategoryCode.MOTORBIKE,
    appraisalMode: AppraisalMode.AT_BRANCH,
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    estimatedLoanVnd: '25000000',
    modelName: 'Honda SH 160i ABS 2024',
    status: LeadStatus.NEW,
    slaDeadlineIso: new Date(Date.now() + 2 * 60 * 1000 + 35 * 1000).toISOString(),
    createdAtIso: new Date(Date.now() - 25 * 1000).toISOString(),
    note: 'Khách đang trên đường ghé 446 Bà Hạt, Diên Hồng, Hồ Chí Minh, cần nhận tiền chuyển khoản nhanh.',
  },
  {
    id: 'lead-446-9015',
    ticketCode: '#446-9015',
    customerName: 'Trương Mỹ Linh',
    phone: '0948119772',
    assetCategory: AssetCategoryCode.CAMERA,
    appraisalMode: AppraisalMode.DOORSTEP,
    branchId: 'BR-HCM-Q10',
    branchName: 'Cầm Đồ Thảo Ty — 446 Bà Hạt',
    estimatedLoanVnd: '35000000',
    modelName: 'Sony Alpha A7 IV (ILCE-7M4)',
    status: LeadStatus.CLAIMED,
    slaDeadlineIso: new Date(Date.now() + 90 * 1000).toISOString(),
    createdAtIso: new Date(Date.now() - 90 * 1000).toISOString(),
    claimedByStaff: 'Trần Minh Quân',
    note: 'Yêu cầu hỗ trợ thẩm định tận nơi tại TP.HCM (khoản vay >= 15 triệu đủ điều kiện).',
  },
];

export const FALLBACK_LEDGER: readonly LedgerEntryDto[] = [
  {
    id: 'led-446-01',
    txCode: 'JRN-446-2611-001',
    contractCode: 'HD-446-8801',
    createdAtIso: '2026-11-03T08:30:12.000Z',
    description: 'Giải ngân gốc cầm cố Cà vẹt Ô tô Mazda CX-5 qua Napas 247',
    debitAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
    creditAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
    amountVnd: '175000000',
    channel: PaymentChannel.BANK_TRANSFER,
  },
  {
    id: 'led-446-02',
    txCode: 'JRN-446-2611-002',
    contractCode: 'HD-446-8802',
    createdAtIso: '2026-11-03T09:45:20.000Z',
    description: 'Giải ngân tiền mặt tại quầy PGD Quận 10 — MacBook Pro M3 Pro',
    debitAccount: LedgerAccountCategory.ASSET_PRINCIPAL_RECEIVABLE,
    creditAccount: LedgerAccountCategory.ASSET_BRANCH_CASH,
    amountVnd: '28000000',
    channel: PaymentChannel.BRANCH_CASH,
  },
  {
    id: 'led-446-03A',
    txCode: 'JRN-446-2611-003',
    contractCode: 'HD-446-8801',
    createdAtIso: '2026-11-03T11:12:05.000Z',
    description: 'Đối soát VietQR tự động — Thu lãi trong hạn BLDS (<=20%/năm)',
    debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
    creditAccount: LedgerAccountCategory.REVENUE_STATUTORY_INTEREST,
    amountVnd: '2700000',
    channel: PaymentChannel.VIETQR_TRANSFER,
  },
  {
    id: 'led-446-03B',
    txCode: 'JRN-446-2611-003',
    contractCode: 'HD-446-8801',
    createdAtIso: '2026-11-03T11:12:05.000Z',
    description: 'Đối soát VietQR tự động — Thu phí thẩm định định kỳ',
    debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
    creditAccount: LedgerAccountCategory.REVENUE_APPRAISAL_FEE,
    amountVnd: '2160000',
    channel: PaymentChannel.VIETQR_TRANSFER,
  },
  {
    id: 'led-446-03C',
    txCode: 'JRN-446-2611-003',
    contractCode: 'HD-446-8801',
    createdAtIso: '2026-11-03T11:12:05.000Z',
    description: 'Đối soát VietQR tự động — Thu phí lưu giữ hồ sơ két sắt',
    debitAccount: LedgerAccountCategory.ASSET_HO_BANK_VIETQR,
    creditAccount: LedgerAccountCategory.REVENUE_STORAGE_FEE,
    amountVnd: '900000',
    channel: PaymentChannel.VIETQR_TRANSFER,
  },
];

export const FALLBACK_ANTT_DK13: readonly AnttDk13RowDto[] = FALLBACK_CONTRACTS.map(
  (c, index) => ({
    stt: index + 1,
    contractCode: c.contractCode,
    dateVn: '03/11/2026',
    customerFullName: c.customerName,
    cccdMasked: c.customerCccdMasked,
    address: c.customerAddress ?? '............................................................',
    collateralSummary: `${c.collateralDescription} (${c.serialOrChassis})`,
    sealBarcode: c.sealBarcode,
    principalVnd: c.principalVnd,
    status: c.status,
  }),
);

export const FALLBACK_DASHBOARD: PosDashboardSummaryDto = {
  pendingLeadsCount: 2,
  activeContractsCount: 3,
  sealedVaultItemsCount: 3,
  cashVaultBalanceVnd: '642000000',
  todayDisbursedVnd: '203000000',
  todayCollectedInterestVnd: '5760000',
};
