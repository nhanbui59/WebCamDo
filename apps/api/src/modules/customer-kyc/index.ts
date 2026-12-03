import { Module } from '@nestjs/common';
import { IamOrgModule } from '../iam-org';
import { LeadsService } from './application/leads.service';
import { LeadsController } from './presentation/leads.controller';

/**
 * Bounded Context: Customer Profiles, O2O Appraisal Leads & eKYC
 * Owns: Customer identity, O2O 3-min SLA leads, AES-256-GCM CCCD/Phone encryption, Blind-index lookup.
 */
@Module({
  imports: [IamOrgModule],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class CustomerKycModule {}

export { LeadsService } from './application/leads.service';
