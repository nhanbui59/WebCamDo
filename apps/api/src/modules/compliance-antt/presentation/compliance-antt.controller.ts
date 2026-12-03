import { Controller, Get, Inject, Query } from '@nestjs/common';
import { StaffRole, type AnttDk13RowDto } from '@webcamdo/contracts';
import { Roles } from '../../../common/guards/auth.decorators';
import { ComplianceAnttService } from '../application/compliance-antt.service';

@Controller('pos/antt-dk13')
export class ComplianceAnttController {
  public constructor(
    @Inject(ComplianceAnttService) private readonly complianceService: ComplianceAnttService,
  ) {}

  @Roles(
    StaffRole.TELLER,
    StaffRole.BRANCH_MANAGER,
    StaffRole.HO_ACCOUNTANT,
    StaffRole.REGIONAL_DIRECTOR,
    StaffRole.SUPER_ADMIN,
  )
  @Get()
  public listAnttRegister(@Query('branchId') branchId?: string): AnttDk13RowDto[] {
    return this.complianceService.listAnttRegister(branchId);
  }
}
