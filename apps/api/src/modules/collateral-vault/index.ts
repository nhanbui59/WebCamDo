import { Module } from '@nestjs/common';
import { CollateralVaultService } from './application/collateral-vault.service';

/**
 * Bounded Context: Collateral Appraisal & Sealed Vault Custody
 * Owns: QR seal barcodes, branch vault inventory, inter-vault transfers (PGD <-> Central Warehouse).
 */
@Module({
  providers: [CollateralVaultService],
  exports: [CollateralVaultService],
})
export class CollateralVaultModule {}

export { CollateralVaultService } from './application/collateral-vault.service';
