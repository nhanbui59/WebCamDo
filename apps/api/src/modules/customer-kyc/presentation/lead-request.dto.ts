import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
  AppraisalMode,
  AssetCategoryCode,
  type ClaimLeadRequestDto,
  type CreateLeadRequestDto,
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

export const VALID_ASSET_CATEGORIES: readonly string[] = Array.from(
  new Set([
    ...Object.values(AssetCategoryCode),
    ...CANONICAL_ASSET_CATEGORIES,
    ...LEGACY_ASSET_CATEGORIES,
  ]),
);
const VALID_APPRAISAL_MODES = Object.values(AppraisalMode);

export class CreateLeadBodyDto implements CreateLeadRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public customerName?: string;

  @IsString()
  @Matches(/^0[35789]\d{8}$/, {
    message: 'Số điện thoại phải là số di động Việt Nam hợp lệ gồm 10 chữ số (bắt đầu bằng 03, 05, 07, 08, 09).',
  })
  public phone!: string;

  @IsString()
  @IsIn(VALID_ASSET_CATEGORIES, {
    message: `Danh mục tài sản thẩm định không hợp lệ.`,
  })
  public assetCategory!: AssetCategoryCode;

  @IsString()
  @IsIn(VALID_APPRAISAL_MODES, {
    message: 'Hình thức thẩm định phải là AT_BRANCH hoặc DOORSTEP.',
  })
  public appraisalMode!: AppraisalMode;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'branchId không được chỉ chứa khoảng trắng.' })
  @MaxLength(64)
  public branchId!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d{5,9}$/, {
    message: 'estimatedLoanVnd phải là số nguyên dương từ 100.000 đến 9.999.999.999 VNĐ.',
  })
  public estimatedLoanVnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  public modelName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  public note?: string;
}

export class ClaimLeadBodyDto implements ClaimLeadRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public staffName?: string;
}
