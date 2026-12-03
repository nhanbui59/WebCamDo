import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AssetCategoryCode,
  CollateralCustodyState,
  DisbursementChannel,
  type ContractLookupRequestDto,
  type CounterSettlementRequestDto,
  type CreatePawnContractRequestDto,
  type UpdateVaultCustodyRequestDto,
} from '@webcamdo/contracts';

const CANONICAL_ASSET_CATEGORIES = ['CAR', 'MOTORBIKE', 'PHONE', 'LAPTOP', 'CAMERA'] as const;
const LEGACY_ASSET_CATEGORIES = [
  'CAR_CAVET',
  'MOTORBIKE_CAVET',
  'MOTORBIKE_CUSTODY',
  'PHONE_LAPTOP',
  'LUXURY_WATCH_GOLD',
  'LUXURY_BAG',
] as const;

export const VALID_PRODUCT_CODES: readonly string[] = Array.from(
  new Set([
    ...Object.values(AssetCategoryCode),
    ...CANONICAL_ASSET_CATEGORIES,
    ...LEGACY_ASSET_CATEGORIES,
  ]),
);
const VALID_DISBURSEMENT_CHANNELS = Object.values(DisbursementChannel);
const VALID_CUSTODY_STATES = Object.values(CollateralCustodyState);
const VALID_SETTLEMENT_ACTIONS = [
  'RENEW_PERIOD',
  'REDEEM_FULL',
  'RENEW_INTEREST',
  'REDEEM_PRINCIPAL',
] as const;

const emptyTrimmedStringToUndefined = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

export class ContractLookupBodyDto implements ContractLookupRequestDto {
  @IsString({ message: 'Mã hợp đồng (contractCode) phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập mã hợp đồng cần tra cứu.' })
  @Matches(/\S/, { message: 'contractCode không được chỉ chứa khoảng trắng.' })
  @MaxLength(32, { message: 'Mã hợp đồng (contractCode) tối đa 32 ký tự.' })
  public contractCode!: string;

  @IsString({ message: '4 số cuối điện thoại (phoneLast4) phải là chuỗi ký tự.' })
  @Matches(/^\d{4}$/, { message: 'phoneLast4 phải gồm đúng 4 chữ số cuối số điện thoại đăng ký.' })
  public phoneLast4!: string;
}

export class CreatePawnContractBodyDto implements CreatePawnContractRequestDto {
  @IsOptional()
  @Transform(emptyTrimmedStringToUndefined)
  @IsString({ message: 'idempotencyKey phải là chuỗi ký tự.' })
  @MaxLength(128, { message: 'Khóa chống trùng lặp (idempotencyKey) tối đa 128 ký tự.' })
  public idempotencyKey?: string;

  @IsOptional()
  @Transform(emptyTrimmedStringToUndefined)
  @IsString({ message: 'Mã hồ sơ hẹn trước (sourceLeadId) phải là chuỗi ký tự.' })
  @MaxLength(64, { message: 'Mã hồ sơ hẹn trước (sourceLeadId) tối đa 64 ký tự.' })
  public sourceLeadId?: string;

  @IsString({ message: 'Mã phòng giao dịch (branchId) phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng chọn phòng giao dịch giải ngân (branchId).' })
  @Matches(/\S/, { message: 'branchId không được chỉ chứa khoảng trắng.' })
  @MaxLength(64, { message: 'Mã phòng giao dịch (branchId) tối đa 64 ký tự.' })
  public branchId!: string;

  @IsString({ message: 'Họ tên khách hàng (customerName) phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập họ và tên khách hàng.' })
  @MaxLength(120, { message: 'Họ và tên khách hàng tối đa 120 ký tự.' })
  public customerName!: string;

  @IsString({ message: 'Số điện thoại khách hàng phải là chuỗi ký tự.' })
  @Matches(/^0[35789]\d{8}$/, {
    message: 'customerPhone phải là số điện thoại di động Việt Nam hợp lệ gồm 10 chữ số.',
  })
  public customerPhone!: string;

  @IsString({ message: 'Số CCCD/CMND khách hàng phải là chuỗi ký tự.' })
  @Matches(/^(?:\d{9}|\d{12})$/, {
    message: 'customerCccd phải gồm đúng 9 chữ số (CMND) hoặc 12 chữ số (CCCD gắn chip).',
  })
  public customerCccd!: string;

  @IsString({ message: 'Địa chỉ khách hàng phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập địa chỉ thường trú/liên hệ của khách hàng.' })
  @MaxLength(250, { message: 'Địa chỉ khách hàng tối đa 250 ký tự.' })
  public customerAddress!: string;

  @IsString({ message: 'Danh mục tài sản (productCode) phải là chuỗi ký tự.' })
  @IsIn(VALID_PRODUCT_CODES, {
    message: `productCode phải thuộc một trong các danh mục chuẩn: ${VALID_PRODUCT_CODES.join(', ')}`,
  })
  public productCode!: AssetCategoryCode | string;

  @IsString({ message: 'principalVnd phải là chuỗi số nguyên VNĐ dương hợp lệ.' })
  @Matches(/^[1-9]\d{5,9}$/, {
    message: 'principalVnd phải là chuỗi số nguyên VNĐ dương hợp lệ (từ 100.000 đến 9.999.999.999).',
  })
  public principalVnd!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Kỳ hạn vay (termMonths) phải là số nguyên tháng.' })
  @Min(1, { message: 'Kỳ hạn vay tối thiểu là 1 tháng.' })
  @Max(60, { message: 'Kỳ hạn vay tối đa là 60 tháng.' })
  public termMonths?: number;

  @IsString({ message: 'Kênh giải ngân (disbursementChannel) phải là chuỗi ký tự.' })
  @IsIn(VALID_DISBURSEMENT_CHANNELS, {
    message: 'disbursementChannel chỉ chấp nhận BRANCH_CASH hoặc BANK_TRANSFER.',
  })
  public disbursementChannel!: DisbursementChannel;

  @IsOptional()
  @Transform(emptyTrimmedStringToUndefined)
  @IsString({ message: 'Thông tin tài khoản nhận tiền phải là chuỗi ký tự.' })
  @MaxLength(180, { message: 'Thông tin tài khoản nhận tiền tối đa 180 ký tự.' })
  public bankAccountInfo?: string;

  @IsString({ message: 'Mô tả tài sản cầm cố phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập mô tả chi tiết tài sản cầm cố.' })
  @MaxLength(250, { message: 'Mô tả tài sản cầm cố tối đa 250 ký tự.' })
  public collateralDescription!: string;

  @IsString({ message: 'Số khung/Số máy/Serial/IMEI phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập số khung, số máy hoặc mã Serial/IMEI tài sản.' })
  @MaxLength(120, { message: 'Số khung/Serial/IMEI tối đa 120 ký tự.' })
  public serialOrChassis!: string;

  @IsString({ message: 'Tình trạng/ODO tài sản phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập tình trạng ngoại quan hoặc số ODO của tài sản.' })
  @MaxLength(200, { message: 'Tình trạng ngoại quan / ODO tối đa 200 ký tự.' })
  public odoOrCondition!: string;

  @IsString({ message: 'Giá trị thẩm định (appraisedValueVnd) phải là chuỗi số nguyên VNĐ.' })
  @Matches(/^[1-9]\d{5,10}$/, {
    message: 'appraisedValueVnd (giá trị định giá tài sản) là bắt buộc và phải là chuỗi số nguyên VNĐ dương.',
  })
  public appraisedValueVnd!: string;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'sealBarcode phải là chuỗi ký tự.' })
  @MaxLength(64, { message: 'sealBarcode tối đa 64 ký tự.' })
  @Matches(/^[#A-Za-z0-9_-]{3,64}$/, {
    message: 'sealBarcode chỉ chấp nhận chữ cái, chữ số, dấu #, gạch ngang (-) và gạch dưới (_) (3–64 ký tự).',
  })
  public sealBarcode?: string;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'vaultBayCode phải là chuỗi ký tự.' })
  @MaxLength(64, { message: 'Mã vị trí lưu kho (vaultBayCode) tối đa 64 ký tự.' })
  @Matches(/^[A-Za-z0-9_\u00C0-\u1EF9-]{2,64}$/, {
    message: 'vaultBayCode chứa ký tự không hợp lệ (cần 2–64 ký tự chữ, số, dấu gạch ngang/dưới).',
  })
  public vaultBayCode?: string;

  @IsOptional()
  @IsArray({ message: 'Danh sách ảnh niêm phong (photoUrls) phải là mảng.' })
  @ArrayMaxSize(10, { message: 'Tối đa 10 đường dẫn ảnh niêm phong trên mỗi hợp đồng.' })
  @IsString({ each: true, message: 'Mỗi đường dẫn ảnh niêm phong phải là chuỗi ký tự.' })
  @MaxLength(512, { each: true, message: 'Mỗi đường dẫn ảnh niêm phong tối đa 512 ký tự.' })
  public photoUrls?: string[];
}

export class CounterSettlementBodyDto {
  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'idempotencyKey phải là chuỗi ký tự.' })
  @MaxLength(128, { message: 'Khóa chống trùng lặp (idempotencyKey) tối đa 128 ký tự.' })
  public idempotencyKey?: string;

  @IsString({ message: 'Nghiệp vụ tất toán (action) phải là chuỗi ký tự.' })
  @IsIn(VALID_SETTLEMENT_ACTIONS, {
    message: 'action chỉ chấp nhận RENEW_PERIOD hoặc REDEEM_FULL.',
  })
  public action!: CounterSettlementRequestDto['action'] | 'RENEW_INTEREST' | 'REDEEM_PRINCIPAL';

  @IsString({ message: 'Kênh thanh toán (paymentChannel) phải là chuỗi ký tự.' })
  @IsIn(VALID_DISBURSEMENT_CHANNELS, {
    message: 'paymentChannel chỉ chấp nhận BRANCH_CASH hoặc BANK_TRANSFER.',
  })
  public paymentChannel!: DisbursementChannel;

  @IsString({ message: 'amountVnd phải là chuỗi số nguyên VNĐ dương hợp lệ.' })
  @Matches(/^[1-9]\d{0,11}$/, {
    message: 'amountVnd phải là chuỗi số nguyên VNĐ dương hợp lệ.',
  })
  public amountVnd!: string;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'Ghi chú giao dịch viên (staffNote) phải là chuỗi ký tự.' })
  @MaxLength(250, { message: 'Ghi chú giao dịch viên (staffNote) tối đa 250 ký tự.' })
  public staffNote?: string;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'Ngày đến hạn đối chiếu (expectedNextDueDateVn) phải là chuỗi YYYY-MM-DD.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Ngày đến hạn đối chiếu (expectedNextDueDateVn) phải có dạng YYYY-MM-DD.',
  })
  public expectedNextDueDateVn?: string;

  @IsOptional()
  @IsBoolean({ message: 'allowPrepayExtraCycle phải là kiểu boolean.' })
  public allowPrepayExtraCycle?: boolean;
}

export class UpdateVaultCustodyBodyDto implements UpdateVaultCustodyRequestDto {
  @IsString({ message: 'Trạng thái lưu kho (custodyState) phải là chuỗi ký tự.' })
  @IsIn(VALID_CUSTODY_STATES, {
    message: `custodyState phải thuộc trạng thái lưu kho hợp lệ: ${VALID_CUSTODY_STATES.join(', ')}`,
  })
  public custodyState!: CollateralCustodyState;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'sealBarcode phải là chuỗi ký tự.' })
  @MaxLength(64, { message: 'sealBarcode tối đa 64 ký tự.' })
  @Matches(/^[#A-Za-z0-9_-]{3,64}$/, {
    message: 'sealBarcode chỉ chấp nhận chữ cái, chữ số, dấu #, gạch ngang (-) và gạch dưới (_) (3–64 ký tự).',
  })
  public sealBarcode?: string;

  @Transform(emptyTrimmedStringToUndefined)
  @IsOptional()
  @IsString({ message: 'vaultBayCode phải là chuỗi ký tự.' })
  @MaxLength(64, { message: 'Mã vị trí lưu kho (vaultBayCode) tối đa 64 ký tự.' })
  @Matches(/^[A-Za-z0-9_\u00C0-\u1EF9-]{2,64}$/, {
    message: 'vaultBayCode chứa ký tự không hợp lệ (cần 2–64 ký tự chữ, số, dấu gạch ngang/dưới).',
  })
  public vaultBayCode?: string;
}
