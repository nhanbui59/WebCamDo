import { AppraisalMode, AssetCategoryCode, type VndString } from '@webcamdo/contracts';

export interface LoanAmountPreset {
  readonly label: string;
  readonly vnd: VndString;
}

export interface StudioAssetCategoryConfig {
  readonly code: AssetCategoryCode;
  readonly cardTitle: string;
  readonly shortTabLabel: string;
  readonly cardSubline: string;
  readonly limitBadge: string;
  readonly studioImageUrl: string;
  readonly studioImageAlt: string;
  readonly modalHeading: string;
  readonly modalSubline: string;
  readonly deviceInputLabel: string;
  readonly devicePlaceholder: string;
  readonly popularModels: readonly string[];
  readonly quickLoanPresets: readonly LoanAmountPreset[];
  readonly defaultMode: AppraisalMode;
  readonly defaultLoanVnd: VndString;
}

export const STUDIO_ASSET_CATEGORIES: readonly StudioAssetCategoryConfig[] = [
  {
    code: AssetCategoryCode.CAR,
    cardTitle: 'Cầm Xe Ô Tô',
    shortTabLabel: 'Ô tô',
    cardSubline: 'Hạn mức tới 2 tỷ • Có giữ cà vẹt',
    limitBadge: 'Tới 2 tỷ',
    studioImageUrl: '/images/studio-car.jpg',
    studioImageAlt: 'Cầm xe ô tô và vay theo đăng ký cà vẹt ô tô chính chủ định giá cao tại Cầm Đồ Thảo Ty',
    modalHeading: 'Báo giá Cầm Xe Ô Tô',
    modalSubline: 'Hỗ trợ cầm xe bãi PCCC hoặc vay theo Cà vẹt vẫn có xe đi lại.',
    deviceInputLabel: 'Ghi hãng xe, dòng xe & năm sản xuất *',
    devicePlaceholder: 'VD: Mazda CX-5 2022, Toyota Vios, Mercedes C200...',
    popularModels: [
      'Mazda CX-5',
      'Toyota Vios',
      'Honda CR-V',
      'VinFast / Mercedes',
    ],
    quickLoanPresets: [
      { label: '100 triệu', vnd: '100000000' },
      { label: '250 triệu', vnd: '250000000' },
      { label: '500 triệu', vnd: '500000000' },
      { label: '1 tỷ', vnd: '1000000000' },
    ],
    defaultMode: AppraisalMode.DOORSTEP,
    defaultLoanVnd: '250000000',
  },
  {
    code: AssetCategoryCode.MOTORBIKE,
    cardTitle: 'Cầm Xe Máy',
    shortTabLabel: 'Xe máy',
    cardSubline: 'Hỗ trợ xe đang trả góp ngân hàng & xe thiếu giấy tờ',
    limitBadge: 'Tới 150 triệu',
    studioImageUrl: '/images/studio-motorbike.jpg',
    studioImageAlt: 'Dịch vụ cầm xe máy các hãng và hỗ trợ xe đang trả góp ngân hàng tại TP.HCM',
    modalHeading: 'Đăng ký tư vấn Cầm Xe Máy',
    modalSubline: 'Hỗ trợ xe đủ cà vẹt, xe đang trả góp ngân hàng và xe thiếu giấy tờ — tư vấn lịch sự, kín đáo.',
    deviceInputLabel: 'Dòng xe máy & tình trạng giấy tờ của Quý khách *',
    devicePlaceholder: 'VD: Xe máy đủ cà vẹt, Xe đang trả góp ngân hàng, Xe thiếu giấy tờ...',
    popularModels: [
      'Xe máy đủ cà vẹt',
      'Xe trả góp ngân hàng',
      'Xe thiếu giấy tờ',
      'Xe tay ga / Xe số',
    ],
    quickLoanPresets: [
      { label: '10 triệu', vnd: '10000000' },
      { label: '20 triệu', vnd: '20000000' },
      { label: '35 triệu', vnd: '35000000' },
      { label: '60 triệu', vnd: '60000000' },
    ],
    defaultMode: AppraisalMode.DOORSTEP,
    defaultLoanVnd: '20000000',
  },
  {
    code: AssetCategoryCode.PHONE,
    cardTitle: 'Cầm Điện Thoại',
    shortTabLabel: 'Điện thoại',
    cardSubline: 'Niêm phong tem vỡ • Chữ ký tươi',
    limitBadge: 'Tới 50 triệu',
    studioImageUrl: '/images/studio-phone.jpg',
    studioImageAlt: 'Cầm điện thoại iPhone Pro Max và Samsung cao cấp niêm phong tem vỡ chữ ký tươi',
    modalHeading: 'Báo giá Cầm Điện Thoại',
    modalSubline: 'Tắt nguồn 100%, dán tem vỡ chữ ký tươi ngay trước mặt Quý khách.',
    deviceInputLabel: 'Ghi dòng điện thoại & dung lượng *',
    devicePlaceholder: 'VD: iPhone 16 Pro Max 256GB, Samsung S24 Ultra...',
    popularModels: [
      'iPhone 16 Pro Max',
      'iPhone 15 Pro Max',
      'iPhone 14 Pro Max',
      'Samsung S24 Ultra',
    ],
    quickLoanPresets: [
      { label: '5 triệu', vnd: '5000000' },
      { label: '10 triệu', vnd: '10000000' },
      { label: '18 triệu', vnd: '18000000' },
      { label: '28 triệu', vnd: '28000000' },
    ],
    defaultMode: AppraisalMode.AT_BRANCH,
    defaultLoanVnd: '18000000',
  },
  {
    code: AssetCategoryCode.LAPTOP,
    cardTitle: 'Cầm Laptop',
    shortTabLabel: 'Laptop',
    cardSubline: 'Tủ chống ẩm • Túi tĩnh điện ESD',
    limitBadge: 'Tới 80 triệu',
    studioImageUrl: '/images/studio-laptop.jpg',
    studioImageAlt: 'Cầm Laptop MacBook Pro và máy trạm đồ họa bảo quản tủ chống ẩm chuyên dụng',
    modalHeading: 'Báo giá Cầm Laptop & MacBook',
    modalSubline: 'Bảo quản túi chống tĩnh điện & tủ hút ẩm, không can thiệp dữ liệu.',
    deviceInputLabel: 'Ghi dòng Laptop / MacBook & cấu hình *',
    devicePlaceholder: 'VD: MacBook Pro M3 16GB, Asus ROG, Dell XPS...',
    popularModels: [
      'MacBook Pro',
      'MacBook Air',
      'Gaming ASUS / MSI',
      'Dell / HP / ThinkPad',
    ],
    quickLoanPresets: [
      { label: '8 triệu', vnd: '8000000' },
      { label: '15 triệu', vnd: '15000000' },
      { label: '25 triệu', vnd: '25000000' },
      { label: '40 triệu', vnd: '40000000' },
    ],
    defaultMode: AppraisalMode.AT_BRANCH,
    defaultLoanVnd: '25000000',
  },
  {
    code: AssetCategoryCode.CAMERA,
    cardTitle: 'Cầm Máy Ảnh',
    shortTabLabel: 'Máy ảnh',
    cardSubline: 'Tủ ẩm quang học 45% • Chống mốc',
    limitBadge: 'Tới 100 triệu',
    studioImageUrl: '/images/studio-camera.jpg',
    studioImageAlt: 'Cầm máy ảnh Mirrorless DSLR Sony Canon Fujifilm và ống kính bảo quản tủ ẩm 45%',
    modalHeading: 'Báo giá Cầm Máy Ảnh & Lens',
    modalSubline: 'Lưu giữ trong tủ chống ẩm kỹ thuật số 45% RH chống rễ tre ống kính.',
    deviceInputLabel: 'Ghi dòng Máy ảnh & Ống kính (Lens) *',
    devicePlaceholder: 'VD: Sony A7 IV + Lens 24-70 GM, Canon R6 Mark II...',
    popularModels: [
      'Sony Alpha A7 IV',
      'Canon EOS R6',
      'Fujifilm X-T5',
      'Lens GM / Flycam',
    ],
    quickLoanPresets: [
      { label: '10 triệu', vnd: '10000000' },
      { label: '20 triệu', vnd: '20000000' },
      { label: '35 triệu', vnd: '35000000' },
      { label: '55 triệu', vnd: '55000000' },
    ],
    defaultMode: AppraisalMode.AT_BRANCH,
    defaultLoanVnd: '25000000',
  },
] as const;

export function getStudioAssetConfig(
  category?: AssetCategoryCode | string | null,
): StudioAssetCategoryConfig {
  const found = STUDIO_ASSET_CATEGORIES.find((item) => item.code === category);
  return found ?? STUDIO_ASSET_CATEGORIES[1]!;
}
