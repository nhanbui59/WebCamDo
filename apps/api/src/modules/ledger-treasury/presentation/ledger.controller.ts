import { Controller, Get, Inject, Query } from '@nestjs/common';
import { StaffRole, type LedgerEntryDto } from '@webcamdo/contracts';
import { Roles } from '../../../common/guards/auth.decorators';
import { LedgerTreasuryService } from '../application/ledger-treasury.service';

@Controller('pos/ledger')
export class LedgerController {
  public constructor(
    @Inject(LedgerTreasuryService) private readonly ledgerService: LedgerTreasuryService,
  ) {}

  @Roles(
    StaffRole.BRANCH_MANAGER,
    StaffRole.HO_ACCOUNTANT,
    StaffRole.REGIONAL_DIRECTOR,
    StaffRole.SUPER_ADMIN,
  )
  @Get()
  public listLedger(
    @Query('branchId') branchId?: string,
    @Query('contractCode') contractCode?: string,
  ): LedgerEntryDto[] {
    return this.ledgerService.listLedgerEntries({
      ...(branchId !== undefined ? { branchId } : {}),
      ...(contractCode !== undefined ? { contractCode } : {}),
    });
  }
}
