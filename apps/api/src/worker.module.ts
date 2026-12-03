import { Module } from '@nestjs/common';
import { EodOverdueWorkerService } from './common/outbox/eod-overdue.worker';
import { PersistenceModule } from './common/store/persistence.module';
import { PawnContractModule } from './modules/pawn-contract';
import { LedgerTreasuryModule } from './modules/ledger-treasury';
import { PaymentVietQrModule } from './modules/payment-vietqr';
import { ComplianceAnttModule } from './modules/compliance-antt';
import { LiquidationModule } from './modules/liquidation';

@Module({
  imports: [
    PersistenceModule,
    PawnContractModule,
    LedgerTreasuryModule,
    PaymentVietQrModule,
    ComplianceAnttModule,
    LiquidationModule,
  ],
  providers: [EodOverdueWorkerService],
  exports: [EodOverdueWorkerService],
})
export class AppWorkerModule {}
