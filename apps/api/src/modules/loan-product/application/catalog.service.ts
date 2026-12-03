import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  BRAND_446,
  type CalculateQuoteRequestDto,
  type CalculateQuoteResponseDto,
  type ValuationModelItemDto,
} from '@webcamdo/contracts';
import {
  VndMoney,
  assertValidPolicySnapshot,
  calculatePeriodCharges,
  resolveProductPolicy,
} from '@webcamdo/financial-engine';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';

const MAX_PORTAL_QUOTE_PRINCIPAL_VND = 2_000_000_000n;

@Injectable()
export class CatalogService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
  ) {}

  public listValuationModels(brand?: string, categoryCode?: string): ValuationModelItemDto[] {
    return this.store.read((state) => {
      return state.valuationModels.filter((item) => {
        if (brand && brand.trim().length > 0 && brand.trim().toUpperCase() !== 'ALL') {
          if (item.brand.toUpperCase() !== brand.trim().toUpperCase()) {
            return false;
          }
        }
        if (categoryCode && categoryCode.trim().length > 0) {
          const reqCat = categoryCode.trim().toUpperCase();
          const itemCat = item.categoryCode.toUpperCase();
          const matches =
            itemCat === reqCat ||
            (reqCat === 'CAR_CAVET' && itemCat === 'CAR') ||
            (reqCat === 'MOTORBIKE_CAVET' && itemCat === 'MOTORBIKE') ||
            (reqCat === 'MOTORBIKE_CUSTODY' && itemCat === 'MOTORBIKE') ||
            (reqCat === 'PHONE_LAPTOP' && (itemCat === 'PHONE' || itemCat === 'LAPTOP')) ||
            (reqCat === 'LUXURY_WATCH_GOLD' && itemCat === 'CAMERA') ||
            (reqCat === 'LUXURY_BAG' && itemCat === 'CAMERA') ||
            (reqCat === 'CAR' && itemCat === 'CAR_CAVET') ||
            (reqCat === 'MOTORBIKE' && (itemCat === 'MOTORBIKE_CAVET' || itemCat === 'MOTORBIKE_CUSTODY')) ||
            (reqCat === 'PHONE' && itemCat === 'PHONE_LAPTOP') ||
            (reqCat === 'LAPTOP' && itemCat === 'PHONE_LAPTOP') ||
            (reqCat === 'CAMERA' && (itemCat === 'LUXURY_WATCH_GOLD' || itemCat === 'LUXURY_BAG'));
          if (!matches) {
            return false;
          }
        }
        return true;
      });
    });
  }

  public calculateQuote(dto: CalculateQuoteRequestDto): CalculateQuoteResponseDto {
    let principal: VndMoney;
    try {
      principal = VndMoney.of(dto.principalVnd);
    } catch (err) {
      throw new BadRequestException(`Invalid principalVnd: ${String(err)}`);
    }

    if (!principal.isPositive() || principal.toBigInt() > MAX_PORTAL_QUOTE_PRINCIPAL_VND) {
      throw new BadRequestException(
        'Hạn mức báo giá trực tuyến hợp lệ nằm trong khoảng từ 100.000 đ đến 2.000.000.000 đ.',
      );
    }

    let policy;
    try {
      policy = resolveProductPolicy(dto.categoryCode);
    } catch {
      throw new BadRequestException(`Danh mục tài sản không hợp lệ: "${dto.categoryCode}".`);
    }
    assertValidPolicySnapshot(policy);

    const periodBreakdown = calculatePeriodCharges(principal, policy.cycleDays, policy);
    const doorstepMin = VndMoney.of(BRAND_446.doorstepMinLoanVnd);

    return {
      principalVnd: principal.toString(),
      termMonths: dto.termMonths,
      monthlyStatutoryInterestVnd: periodBreakdown.statutoryInterest.toString(),
      monthlyAppraisalFeeVnd: periodBreakdown.appraisalFee.toString(),
      monthlyStorageFeeVnd: periodBreakdown.storageFee.toString(),
      monthlyTotalChargeVnd: periodBreakdown.totalCharge.toString(),
      annualStatutoryRatePct: Number((policy.annualStatutoryInterestBps / 100).toFixed(2)),
      earlyRedemptionPenaltyVnd: '0',
      doorstepEligible: principal.toBigInt() >= doorstepMin.toBigInt(),
    };
  }
}
