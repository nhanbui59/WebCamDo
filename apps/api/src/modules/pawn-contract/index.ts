import { Module } from '@nestjs/common';
import { CollateralVaultModule } from '../collateral-vault';
import { ComplianceAnttModule } from '../compliance-antt';
import { CustomerKycModule } from '../customer-kyc';
import { IamOrgModule } from '../iam-org';
import { LedgerTreasuryModule } from '../ledger-treasury';
import { LiquidationModule } from '../liquidation';
import { PawnContractService } from './application/pawn-contract.service';
import { PortalContractsController } from './presentation/portal-contracts.controller';
import { PosContractsController } from './presentation/pos-contracts.controller';

/**
 * Bounded Context: Pawn Contract Core Lifecycle
 * Owns: Contract creation, disbursement orchestration, period renewal, partial principal paydown, redemption.
 */
@Module({
  imports: [
    IamOrgModule,
    CustomerKycModule,
    CollateralVaultModule,
    LedgerTreasuryModule,
    ComplianceAnttModule,
    LiquidationModule,
  ],
  controllers: [PosContractsController, PortalContractsController],
  providers: [PawnContractService],
  exports: [PawnContractService],
})
export class PawnContractModule {}

export * from './domain/contract-state-machine';
export { PawnContractService } from './application/pawn-contract.service';
