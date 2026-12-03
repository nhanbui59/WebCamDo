import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { BranchCityCode, type BranchLocationDto } from '@webcamdo/contracts';
import { getOptionalRequestContext } from '../../../common/context/request-context';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';

const VALID_CITY_CODES = new Set<string>(Object.values(BranchCityCode));

@Injectable()
export class BranchesService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
  ) {}

  public listBranches(city?: string): BranchLocationDto[] {
    return this.store.read((state) => {
      if (!city || city.trim().length === 0 || city.trim().toUpperCase() === 'ALL') {
        return [...state.branches];
      }
      const normalizedCity = city.trim().toUpperCase();
      if (!VALID_CITY_CODES.has(normalizedCity)) {
        throw new BadRequestException(`Mã tỉnh/thành phố không hợp lệ: "${city}".`);
      }
      return state.branches.filter((b) => b.cityCode.toUpperCase() === normalizedCity);
    });
  }

  /**
   * Strictly resolves a branch by exact `id` or `code` (never fuzzy-matching or silently falling back on typos/homoglyphs).
   */
  public resolveBranch(branchIdOrCode?: string): BranchLocationDto {
    return this.store.read((state) => {
      if (!branchIdOrCode || branchIdOrCode.trim().length === 0) {
        const ctx = getOptionalRequestContext();
        if (ctx?.activeBranchId) {
          const home = state.branches.find((b) => b.id === ctx.activeBranchId);
          if (home) {
            return home;
          }
        }
        return state.branches[0]!;
      }

      const needle = branchIdOrCode.trim().toUpperCase();
      const exact = state.branches.find(
        (b) => b.id.toUpperCase() === needle || b.code.toUpperCase() === needle,
      );
      if (!exact) {
        throw new BadRequestException(
          `Mã phòng giao dịch không tồn tại hoặc không hợp lệ: "${branchIdOrCode}".`,
        );
      }
      return exact;
    });
  }
}
