import { Module } from '@nestjs/common';
import { ComplianceAnttModule } from '../compliance-antt';
import { IamOrgModule } from '../iam-org';
import { LedgerTreasuryModule } from '../ledger-treasury';
import { LiquidationService } from './application/liquidation.service';
import { LiquidationController } from './presentation/liquidation.controller';

/**
 * Bounded Context: Overdue Asset Liquidation & 15-Minute Atomic Reservation
 * Owns: Liquidation valuation board, 15-minute reservation TTL lock, contract-payment liquidation block.
 */
@Module({
  imports: [IamOrgModule, LedgerTreasuryModule, ComplianceAnttModule],
  controllers: [LiquidationController],
  providers: [LiquidationService],
  exports: [LiquidationService],
})
export class LiquidationModule {}

export { LiquidationService } from './application/liquidation.service';
