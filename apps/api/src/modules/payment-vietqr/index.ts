import { Module } from '@nestjs/common';
import { ComplianceAnttModule } from '../compliance-antt';
import { LedgerTreasuryModule } from '../ledger-treasury';
import { LiquidationModule } from '../liquidation';
import { PawnContractModule } from '../pawn-contract';
import { PaymentVietQrService } from './application/payment-vietqr.service';
import {
  PaymentVietQrController,
  VietQrWebhookSignatureGuard,
} from './presentation/payment-vietqr.controller';

/**
 * Bounded Context: Dynamic VietQR, Bank Disbursement & Webhook Reconciliation
 * Owns: Napas 247 VA generation, idempotent webhook ingestion, overpayment suspense routing.
 */
@Module({
  imports: [PawnContractModule, LedgerTreasuryModule, LiquidationModule, ComplianceAnttModule],
  controllers: [PaymentVietQrController],
  providers: [PaymentVietQrService, VietQrWebhookSignatureGuard],
  exports: [PaymentVietQrService],
})
export class PaymentVietQrModule {}

export { PaymentVietQrService } from './application/payment-vietqr.service';
