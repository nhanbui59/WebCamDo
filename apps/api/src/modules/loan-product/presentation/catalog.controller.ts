import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Query } from '@nestjs/common';
import type {
  CalculateQuoteResponseDto,
  ValuationModelItemDto,
} from '@webcamdo/contracts';
import { Public, RateLimit } from '../../../common/guards/auth.decorators';
import { CatalogService } from '../application/catalog.service';
import { CalculateQuoteBodyDto } from './catalog-request.dto';

@Public()
@Controller('catalog')
export class CatalogController {
  public constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
  ) {}

  @Get('valuation-models')
  public listValuationModels(
    @Query('brand') brand?: string,
    @Query('categoryCode') categoryCode?: string,
  ): ValuationModelItemDto[] {
    return this.catalogService.listValuationModels(brand, categoryCode);
  }

  @RateLimit({ bucket: 'catalog-quote', maxRequests: 60, windowMs: 60_000 })
  @Post('calculate-quote')
  @HttpCode(HttpStatus.OK)
  public calculateQuote(@Body() body: CalculateQuoteBodyDto): CalculateQuoteResponseDto {
    return this.catalogService.calculateQuote(body);
  }
}
