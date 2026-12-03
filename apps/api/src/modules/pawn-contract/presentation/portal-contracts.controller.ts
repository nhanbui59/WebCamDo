import { Body, Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import type { CustomerContractLookupDto } from '@webcamdo/contracts';
import { Public, RateLimit } from '../../../common/guards/auth.decorators';
import { PawnContractService } from '../application/pawn-contract.service';
import { ContractLookupBodyDto } from './pawn-contract-request.dto';

@Controller('portal/contracts')
export class PortalContractsController {
  public constructor(
    @Inject(PawnContractService) private readonly pawnContractService: PawnContractService,
  ) {}

  @Public()
  @RateLimit({ bucket: 'portal-contract-lookup', maxRequests: 5, windowMs: 60_000 })
  @Post('lookup')
  @HttpCode(HttpStatus.OK)
  public lookupContract(@Body() body: ContractLookupBodyDto): CustomerContractLookupDto {
    return this.pawnContractService.lookupPortalContract(body);
  }
}
