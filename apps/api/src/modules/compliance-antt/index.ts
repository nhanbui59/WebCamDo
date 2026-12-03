import { Module } from '@nestjs/common';
import { IamOrgModule } from '../iam-org';
import { ComplianceAnttService } from './application/compliance-antt.service';
import { ComplianceAnttController } from './presentation/compliance-antt.controller';

/**
 * Bounded Context: Regulatory Compliance (Decree 96 ANTT) & Immutable Audit Trail
 * Owns: Police pawnshop register export (Sổ quản lý ANTT ĐK13), PII access audit logs, contract print snapshots.
 */
@Module({
  imports: [IamOrgModule],
  controllers: [ComplianceAnttController],
  providers: [ComplianceAnttService],
  exports: [ComplianceAnttService],
})
export class ComplianceAnttModule {}

export { ComplianceAnttService } from './application/compliance-antt.service';
