import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { StaffRole, type LeadRecordDto } from '@webcamdo/contracts';
import { Public, RateLimit, Roles } from '../../../common/guards/auth.decorators';
import type { AuthenticatedHttpRequest } from '../../../common/guards/jwt-auth.guard';
import { LeadsService } from '../application/leads.service';
import { ClaimLeadBodyDto, CreateLeadBodyDto } from './lead-request.dto';

@Roles(
  StaffRole.TELLER,
  StaffRole.APPRAISER,
  StaffRole.BRANCH_MANAGER,
  StaffRole.SUPER_ADMIN,
)
@Controller('leads')
export class LeadsController {
  public constructor(
    @Inject(LeadsService) private readonly leadsService: LeadsService,
  ) {}

  @Get()
  public listLeads(
    @Query('status') status?: string,
    @Query('branchId') branchId?: string,
  ): LeadRecordDto[] {
    return this.leadsService.listLeads({
      ...(status !== undefined ? { status } : {}),
      ...(branchId !== undefined ? { branchId } : {}),
    });
  }

  @Get(':id')
  public getLead(@Param('id') id: string): LeadRecordDto {
    return this.leadsService.getLeadById(id);
  }

  @Public()
  @RateLimit({ bucket: 'portal-create-lead', maxRequests: 10, windowMs: 60_000 })
  @Post()
  public async createLead(@Body() body: CreateLeadBodyDto): Promise<LeadRecordDto> {
    return this.leadsService.createLead(body);
  }

  @Patch(':id/claim')
  public async claimLead(
    @Param('id') id: string,
    @Body() body: ClaimLeadBodyDto,
    @Req() req: AuthenticatedHttpRequest,
  ): Promise<LeadRecordDto> {
    return this.leadsService.claimLead(id, body, req.staff);
  }
}
