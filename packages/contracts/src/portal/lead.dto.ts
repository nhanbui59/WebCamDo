import type { VndString } from '../enums/domain-enums';
import type { AnyAssetCategoryCode, AssetCategoryCode } from './valuation.dto';

export const AppraisalMode = {
  AT_BRANCH: 'AT_BRANCH',
  DOORSTEP: 'DOORSTEP',
} as const;
export type AppraisalMode = (typeof AppraisalMode)[keyof typeof AppraisalMode];

export const LeadStatus = {
  NEW: 'NEW',
  CLAIMED: 'CLAIMED',
  CONVERTED: 'CONVERTED',
  EXPIRED: 'EXPIRED',
} as const;
export type LeadStatus = (typeof LeadStatus)[keyof typeof LeadStatus];

export interface CreateLeadRequestDto {
  readonly customerName?: string | undefined;
  readonly phone: string;
  readonly assetCategory: AnyAssetCategoryCode;
  readonly appraisalMode: AppraisalMode;
  readonly branchId: string;
  readonly estimatedLoanVnd?: VndString | undefined;
  readonly modelName?: string | undefined;
  readonly note?: string | undefined;
}

export interface LeadRecordDto {
  readonly id: string;
  readonly ticketCode: string;
  readonly customerName: string;
  readonly phone: string;
  readonly assetCategory: AnyAssetCategoryCode;
  readonly appraisalMode: AppraisalMode;
  readonly branchId: string;
  readonly branchName: string;
  readonly estimatedLoanVnd: VndString;
  readonly modelName: string;
  readonly status: LeadStatus;
  readonly slaDeadlineIso: string;
  readonly createdAtIso: string;
  readonly claimedByStaff?: string | undefined;
  readonly convertedContractCode?: string | undefined;
  readonly note?: string | undefined;
}

export interface ClaimLeadRequestDto {
  readonly staffName?: string | undefined;
}
