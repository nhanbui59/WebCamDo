import { AsyncLocalStorage } from 'node:async_hooks';
import { ForbiddenException } from '@nestjs/common';
import { StaffRole, type BranchLocationDto } from '@webcamdo/contracts';

export interface RequestTenantContext {
  readonly traceId: string;
  readonly actorType: 'STAFF' | 'CUSTOMER' | 'SYSTEM_WEBHOOK' | 'SYSTEM_WORKER';
  readonly actorId: string;
  readonly staffRole?: StaffRole;
  readonly activeBranchId?: string;
  readonly accessibleBranchIds: readonly string[];
}

export const requestContextStorage = new AsyncLocalStorage<RequestTenantContext>();

export function getOptionalRequestContext(): RequestTenantContext | undefined {
  return requestContextStorage.getStore();
}

export function getRequiredRequestContext(): RequestTenantContext {
  const ctx = requestContextStorage.getStore();
  if (!ctx) {
    throw new Error('Missing RequestTenantContext: database branch isolation aborted.');
  }
  return ctx;
}

const HQ_CROSS_BRANCH_ROLES: readonly StaffRole[] = [
  StaffRole.HO_ACCOUNTANT,
  StaffRole.REGIONAL_DIRECTOR,
  StaffRole.SUPER_ADMIN,
  StaffRole.CENTRAL_VAULT_KEEPER,
];

export function isHeadquartersCrossBranchRole(role?: StaffRole): boolean {
  return role !== undefined && HQ_CROSS_BRANCH_ROLES.includes(role);
}

/**
 * Enforces horizontal multi-branch isolation on any record belonging to `targetBranchId`.
 * Non-HQ staff attempting to read or mutate another branch's contract/lead/ledger receive 403 Forbidden.
 */
export function assertStaffCanAccessBranch(targetBranchId: string): void {
  const ctx = requestContextStorage.getStore();
  if (!ctx || (ctx.actorType !== 'STAFF' && ctx.actorType !== 'SYSTEM_WORKER')) {
    throw new ForbiddenException(
      'Yêu cầu ngữ cảnh nhân sự hợp lệ để truy cập dữ liệu phân quyền chi nhánh.',
    );
  }
  if (ctx.actorType === 'SYSTEM_WORKER' || isHeadquartersCrossBranchRole(ctx.staffRole)) {
    return;
  }
  if (!ctx.accessibleBranchIds.includes(targetBranchId)) {
    throw new ForbiddenException(
      `Nhân sự (${ctx.actorId}) không có quyền truy cập dữ liệu của phòng giao dịch "${targetBranchId}".`,
    );
  }
}

export type ScopedBranchFilter =
  | { readonly mode: 'ALL' }
  | { readonly mode: 'ALLOWED_SET'; readonly branchIds: ReadonlySet<string> };

/**
 * Resolves a query `branchId` against the authenticated staff's `accessibleBranchIds`
 * so omitting `branchId` or passing `branchId=ALL` NEVER leaks other branches to counter staff.
 * Fails closed if invoked outside an authenticated STAFF / SYSTEM_WORKER context.
 */
export function resolveScopedBranchFilter(
  requestedBranchId: string | undefined,
  resolveExactBranch: (idOrCode: string) => BranchLocationDto,
): ScopedBranchFilter {
  const ctx = requestContextStorage.getStore();
  if (!ctx || (ctx.actorType !== 'STAFF' && ctx.actorType !== 'SYSTEM_WORKER')) {
    throw new ForbiddenException(
      'Yêu cầu ngữ cảnh nhân sự hợp lệ để truy vấn danh sách theo chi nhánh.',
    );
  }

  const hasExplicitBranch =
    requestedBranchId !== undefined &&
    requestedBranchId.trim().length > 0 &&
    requestedBranchId.trim().toUpperCase() !== 'ALL';

  if (hasExplicitBranch) {
    const branch = resolveExactBranch(requestedBranchId!);
    assertStaffCanAccessBranch(branch.id);
    return { mode: 'ALLOWED_SET', branchIds: new Set([branch.id]) };
  }

  if (ctx.actorType === 'SYSTEM_WORKER' || isHeadquartersCrossBranchRole(ctx.staffRole)) {
    return { mode: 'ALL' };
  }

  return {
    mode: 'ALLOWED_SET',
    branchIds: new Set(ctx.accessibleBranchIds),
  };
}
