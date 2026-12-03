import { Module } from '@nestjs/common';
import { CatalogService } from './application/catalog.service';
import { CatalogController } from './presentation/catalog.controller';

/**
 * Bounded Context: Loan Products & Valuation Catalog
 * Owns: Product templates, Statutory Interest + Appraisal/Storage Fee schedules, LTV matrices.
 */
@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class LoanProductModule {}

export { CatalogService } from './application/catalog.service';
