import type { AppraisalMode, AssetCategoryCode, VndString } from '@webcamdo/contracts';

export const PORTAL_QUICK_LOAN_EVENT = 'portal:quick-loan-request';

export interface QuickLoanPrefillDetail {
  readonly assetCategory?: AssetCategoryCode | undefined;
  readonly appraisalMode?: AppraisalMode | undefined;
  readonly branchId?: string | undefined;
  readonly estimatedLoanVnd?: VndString | undefined;
  readonly modelName?: string | undefined;
  readonly forceModal?: boolean | undefined;
}

export function triggerQuickLoanPrefill(detail: QuickLoanPrefillDetail = {}): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<QuickLoanPrefillDetail>(PORTAL_QUICK_LOAN_EVENT, {
      detail: { ...detail, forceModal: true },
    }),
  );
}
