import { Module } from '@nestjs/common';
import { BranchesService } from './application/branches.service';
import { StaffAuthService } from './application/staff-auth.service';
import { AuthController } from './presentation/auth.controller';
import { BranchesController } from './presentation/branches.controller';
import { HealthController } from './presentation/health.controller';

/**
 * Bounded Context: IAM & Organization Hierarchy
 * Owns: Company (HO) -> Region -> Branch (PGD) -> CashDrawer/Vault, Staff RBAC, Sessions.
 * Public Facade: Export ONLY Facade/Port services here; never export internal repositories.
 */
@Module({
  controllers: [HealthController, BranchesController, AuthController],
  providers: [BranchesService, StaffAuthService],
  exports: [BranchesService, StaffAuthService],
})
export class IamOrgModule {}

export { BranchesService } from './application/branches.service';
export { StaffAuthService, DEV_DEFAULT_STAFF_PASSWORD } from './application/staff-auth.service';
