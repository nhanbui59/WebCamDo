import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { SimulateVietQrSettlementRequestDto } from '@webcamdo/contracts';

export class SimulateVietQrSettlementBodyDto implements SimulateVietQrSettlementRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  public contractCode!: string;

  @IsString()
  @Matches(/^[1-9]\d{0,11}$/, {
    message: 'amountVnd phải là chuỗi số nguyên VNĐ dương hợp lệ.',
  })
  public amountVnd!: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  public transferMemo!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{6,80}$/, {
    message: 'bankTxnId (mã giao dịch ngân hàng Napas/FT) bắt buộc từ 6–80 ký tự chữ/số.',
  })
  public bankTxnId!: string;
}
