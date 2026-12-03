import { Type } from 'class-transformer';
import { IsIn, IsInt, IsString, Matches, Max, Min } from 'class-validator';
import { AssetCategoryCode, type CalculateQuoteRequestDto } from '@webcamdo/contracts';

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

export class CalculateQuoteBodyDto implements CalculateQuoteRequestDto {
  @IsString()
  @Matches(/^[1-9]\d{5,9}$/, {
    message: 'principalVnd must be an integer VND string between 100,000 and 9,999,999,999',
  })
  public principalVnd!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  public termMonths!: number;

  @IsString()
  @IsIn(VALID_ASSET_CATEGORIES, {
    message: `categoryCode must be one of: ${VALID_ASSET_CATEGORIES.join(', ')}`,
  })
  public categoryCode!: AssetCategoryCode;
}
