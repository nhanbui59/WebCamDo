import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { TenantContextInterceptor } from './common/guards/tenant-context.interceptor';
import { AuditLoggingInterceptor } from './common/http/audit-logging.interceptor';
import { PersistenceModule } from './common/store/persistence.module';
import { IamOrgModule } from './modules/iam-org';
import { CustomerKycModule } from './modules/customer-kyc';
import { LoanProductModule } from './modules/loan-product';
import { PawnContractModule } from './modules/pawn-contract';
import { CollateralVaultModule } from './modules/collateral-vault';
import { LedgerTreasuryModule } from './modules/ledger-treasury';
import { PaymentVietQrModule } from './modules/payment-vietqr';
import { LiquidationModule } from './modules/liquidation';
import { ComplianceAnttModule } from './modules/compliance-antt';

@Module({
  imports: [
    PersistenceModule,
    IamOrgModule,
    CustomerKycModule,
    LoanProductModule,
    PawnContractModule,
    CollateralVaultModule,
    LedgerTreasuryModule,
    PaymentVietQrModule,
    LiquidationModule,
    ComplianceAnttModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditLoggingInterceptor,
    },
  ],
})
export class AppHttpModule {}
