import { Module } from '@nestjs/common';
import { IamOrgModule } from '../iam-org';
import { LedgerTreasuryService } from './application/ledger-treasury.service';
import { LedgerController } from './presentation/ledger.controller';

/**
 * Bounded Context: Double-Entry Accounting Ledger & Branch Cash Treasury
 * Owns: Append-only journal entries/lines, PGD shift cash drawers, HO inter-branch clearing, reversals.
 */
@Module({
  imports: [IamOrgModule],
  controllers: [LedgerController],
  providers: [LedgerTreasuryService],
  exports: [LedgerTreasuryService],
})
export class LedgerTreasuryModule {}

export {
  LedgerTreasuryService,
  type DoubleEntryLegInput,
} from './application/ledger-treasury.service';
