import { Inject, Injectable } from '@nestjs/common';
import { BRAND_446, type AnttDk13RowDto, type ContractStatus } from '@webcamdo/contracts';
import { resolveScopedBranchFilter } from '../../../common/context/request-context';
import { sanitizeCleanText } from '../../../common/security/crypto-vault';
import { JsonFileStoreService } from '../../../common/store/json-file-store.service';
import type {
  PersistedStoreState,
  StoredPawnContractRecord,
} from '../../../common/store/store.types';
import { BranchesService } from '../../iam-org';

@Injectable()
export class ComplianceAnttService {
  public constructor(
    @Inject(JsonFileStoreService) private readonly store: JsonFileStoreService,
    @Inject(BranchesService) private readonly branchesService: BranchesService,
  ) {}

  public listAnttRegister(branchId?: string): AnttDk13RowDto[] {
    const branchScope = resolveScopedBranchFilter(branchId, (id) =>
      this.branchesService.resolveBranch(id),
    );

    return this.store.read((state) => {
      const statusByContract = new Map<string, ContractStatus>();
      for (const c of state.contracts) {
        statusByContract.set(c.contractCode, c.status);
      }

      const filtered = state.anttRows.filter((row) => {
        if (branchScope.mode === 'ALLOWED_SET' && !branchScope.branchIds.has(row.branchId)) {
          return false;
        }
        return true;
      });

      return filtered.map((row, idx) => ({
        stt: idx + 1,
        contractCode: row.contractCode,
        dateVn: row.dateVn,
        customerFullName: row.customerFullName,
        cccdMasked: row.cccdMasked,
        address: row.address,
        collateralSummary: row.collateralSummary,
        sealBarcode: row.sealBarcode,
        principalVnd: row.principalVnd,
        status: statusByContract.get(row.contractCode) ?? row.status,
      }));
    });
  }

  public appendContractRowInState(
    state: PersistedStoreState,
    contract: StoredPawnContractRecord,
  ): void {
    const nextStt = state.anttRows.length + 1;
    state.anttRows.push({
      stt: nextStt,
      branchId: contract.branchId,
      contractCode: sanitizeCleanText(contract.contractCode),
      dateVn: contract.disbursedDateVn,
      customerFullName: sanitizeCleanText(contract.customerName),
      cccdMasked: sanitizeCleanText(contract.customerCccdMasked),
      address: sanitizeCleanText(contract.customerAddress ?? BRAND_446.headquartersAddress),
      collateralSummary: sanitizeCleanText(
        `${contract.collateralDescription} (SN/SK: ${contract.serialOrChassis})`,
      ),
      sealBarcode: sanitizeCleanText(contract.sealBarcode),
      principalVnd: contract.principalVnd,
      status: contract.status,
    });
  }

  public syncContractStatusInState(
    state: PersistedStoreState,
    contractCode: string,
    newStatus: ContractStatus,
  ): void {
    const idx = state.anttRows.findIndex((r) => r.contractCode === contractCode);
    if (idx !== -1) {
      const existing = state.anttRows[idx]!;
      state.anttRows[idx] = {
        ...existing,
        status: newStatus,
      };
    }
  }
}
