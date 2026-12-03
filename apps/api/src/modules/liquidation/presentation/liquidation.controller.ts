import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { StaffRole, type LiquidationItemDto } from '@webcamdo/contracts';
import { Public, RateLimit, Roles } from '../../../common/guards/auth.decorators';
import { LiquidationService } from '../application/liquidation.service';
import {
  ReserveLiquidationBodyDto,
  UpdateLiquidationStatusBodyDto,
} from './liquidation-request.dto';

@Controller('liquidation')
export class LiquidationController {
  public constructor(
    @Inject(LiquidationService) private readonly liquidationService: LiquidationService,
  ) {}

  @Public()
  @Get()
  public async listLiquidation(
    @Query('categoryCode') categoryCode?: string,
    @Query('status') status?: string,
    @Query('branchId') branchId?: string,
  ): Promise<LiquidationItemDto[]> {
    return this.liquidationService.listItems({
      ...(categoryCode !== undefined ? { categoryCode } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(branchId !== undefined ? { branchId } : {}),
    });
  }

  @Public()
  @RateLimit({ bucket: 'portal-liquidation-reserve', maxRequests: 2, windowMs: 15 * 60_000 })
  @Post(':id/reserve')
  @HttpCode(HttpStatus.OK)
  public async reserveLiquidation(
    @Param('id') id: string,
    @Body() body: ReserveLiquidationBodyDto,
  ): Promise<LiquidationItemDto> {
    return this.liquidationService.reserveItem(id, body);
  }

  @Roles(
    StaffRole.BRANCH_MANAGER,
    StaffRole.CENTRAL_VAULT_KEEPER,
    StaffRole.HO_ACCOUNTANT,
    StaffRole.SUPER_ADMIN,
  )
  @Patch(':id/status')
  public async updateLiquidationStatus(
    @Param('id') id: string,
    @Body() body: UpdateLiquidationStatusBodyDto,
  ): Promise<LiquidationItemDto> {
    return this.liquidationService.updateItemStatusByStaff(id, body.status, {
      soldPriceVnd: body.soldPriceVnd,
      paymentChannel: body.paymentChannel,
      buyerName: body.buyerName,
      buyerPhone: body.buyerPhone,
    });
  }
}
