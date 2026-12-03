import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  StaffRole,
  type PawnContractDetailDto,
  type PosDashboardSummaryDto,
} from '@webcamdo/contracts';
import { Roles } from '../../../common/guards/auth.decorators';
import { PawnContractService } from '../application/pawn-contract.service';
import {
  CounterSettlementBodyDto,
  CreatePawnContractBodyDto,
  UpdateVaultCustodyBodyDto,
} from './pawn-contract-request.dto';

const ALL_AUTHENTICATED_STAFF_ROLES = Object.values(StaffRole);

@Roles(...ALL_AUTHENTICATED_STAFF_ROLES)
@Controller('pos')
export class PosContractsController {
  public constructor(
    @Inject(PawnContractService) private readonly pawnContractService: PawnContractService,
  ) {}

  @Get('dashboard')
  public getDashboard(@Query('branchId') branchId?: string): PosDashboardSummaryDto {
    return this.pawnContractService.getDashboardSummary(branchId);
  }

  @Get('contracts')
  public listContracts(
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ): PawnContractDetailDto[] {
    return this.pawnContractService.listPosContracts({
      ...(branchId !== undefined ? { branchId } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(q !== undefined ? { q } : {}),
    });
  }

  @Get('contracts/:id')
  public getContract(@Param('id') id: string): PawnContractDetailDto {
    return this.pawnContractService.getPosContractByIdOrCode(id);
  }

  @Roles(
    StaffRole.TELLER,
    StaffRole.APPRAISER,
    StaffRole.BRANCH_MANAGER,
    StaffRole.SUPER_ADMIN,
  )
  @Post('contracts')
  public async createContract(
    @Body() body: CreatePawnContractBodyDto,
    @Headers('x-idempotency-key') headerIdempKey?: string,
    @Headers('idempotency-key') stdIdempKey?: string,
  ): Promise<PawnContractDetailDto> {
    const resolvedKey = body.idempotencyKey ?? headerIdempKey ?? stdIdempKey;
    return this.pawnContractService.createContract({
      ...body,
      ...(resolvedKey ? { idempotencyKey: resolvedKey } : {}),
    });
  }

  @Roles(
    StaffRole.TELLER,
    StaffRole.BRANCH_MANAGER,
    StaffRole.HO_ACCOUNTANT,
    StaffRole.SUPER_ADMIN,
  )
  @Post('contracts/:id/settle')
  @HttpCode(HttpStatus.OK)
  public async settleContract(
    @Param('id') id: string,
    @Body() body: CounterSettlementBodyDto,
    @Headers('x-idempotency-key') headerIdempKey?: string,
    @Headers('idempotency-key') stdIdempKey?: string,
  ): Promise<PawnContractDetailDto> {
    const resolvedKey = body.idempotencyKey ?? headerIdempKey ?? stdIdempKey;
    return this.pawnContractService.settleCounterContract(id, {
      ...body,
      ...(resolvedKey ? { idempotencyKey: resolvedKey } : {}),
    });
  }

  @Roles(
    StaffRole.TELLER,
    StaffRole.APPRAISER,
    StaffRole.BRANCH_MANAGER,
    StaffRole.CENTRAL_VAULT_KEEPER,
    StaffRole.SUPER_ADMIN,
  )
  @Patch('contracts/:id/custody')
  public async updateCustody(
    @Param('id') id: string,
    @Body() body: UpdateVaultCustodyBodyDto,
  ): Promise<PawnContractDetailDto> {
    return this.pawnContractService.updateVaultCustody(id, body);
  }
}
