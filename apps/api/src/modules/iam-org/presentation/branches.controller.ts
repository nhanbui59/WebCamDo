import { Controller, Get, Inject, Query } from '@nestjs/common';
import type { BranchLocationDto } from '@webcamdo/contracts';
import { Public } from '../../../common/guards/auth.decorators';
import { BranchesService } from '../application/branches.service';

@Controller('branches')
export class BranchesController {
  public constructor(
    @Inject(BranchesService) private readonly branchesService: BranchesService,
  ) {}

  @Public()
  @Get()
  public listBranches(@Query('city') city?: string): BranchLocationDto[] {
    return this.branchesService.listBranches(city);
  }
}
