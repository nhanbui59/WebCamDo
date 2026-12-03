import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
  DisbursementChannel,
  LiquidationStatus,
  type ReserveLiquidationRequestDto,
} from '@webcamdo/contracts';

const ALLOWED_MANAGER_LIQUIDATION_STATUSES: readonly LiquidationStatus[] = [
  LiquidationStatus.AVAILABLE,
  LiquidationStatus.SOLD,
];
const VALID_CHANNELS = Object.values(DisbursementChannel);

export class ReserveLiquidationBodyDto implements ReserveLiquidationRequestDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'Họ tên người đặt giữ chỗ không được chỉ chứa khoảng trắng.' })
  @MaxLength(120)
  public customerName!: string;

  @IsString()
  @Matches(/^0[35789]\d{8}$/, {
    message: 'Số điện thoại đặt giữ chỗ phải là số di động Việt Nam hợp lệ gồm 10 chữ số.',
  })
  public phone!: string;
}

export class UpdateLiquidationStatusBodyDto {
  @IsString()
  @IsIn(ALLOWED_MANAGER_LIQUIDATION_STATUSES, {
    message: 'Trạng thái cập nhật kho thanh lý chỉ chấp nhận AVAILABLE hoặc SOLD.',
  })
  public status!: LiquidationStatus;

  @IsOptional()
  @IsString()
  @Matches(/^[1-9]\d{0,11}$/, {
    message: 'soldPriceVnd phải là chuỗi số nguyên VNĐ dương hợp lệ.',
  })
  public soldPriceVnd?: string;

  @IsOptional()
  @IsString()
  @IsIn(VALID_CHANNELS, {
    message: 'paymentChannel chỉ chấp nhận BRANCH_CASH hoặc BANK_TRANSFER.',
  })
  public paymentChannel?: DisbursementChannel;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  public buyerName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^0[35789]\d{8}$/, {
    message: 'buyerPhone phải là số di động Việt Nam hợp lệ gồm 10 chữ số.',
  })
  public buyerPhone?: string;
}
