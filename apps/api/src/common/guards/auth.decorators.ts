import { SetMetadata } from '@nestjs/common';
import type { StaffRole } from '@webcamdo/contracts';

export const IS_PUBLIC_ROUTE_KEY = 'camdo446:isPublicRoute';
export const REQUIRED_STAFF_ROLES_KEY = 'camdo446:requiredStaffRoles';
export const RATE_LIMIT_RULE_KEY = 'camdo446:rateLimitRule';

export interface RateLimitRule {
  readonly bucket: string;
  readonly maxRequests: number;
  readonly windowMs: number;
}

export const Public = () => SetMetadata(IS_PUBLIC_ROUTE_KEY, true);

export const Roles = (...roles: readonly StaffRole[]) =>
  SetMetadata(REQUIRED_STAFF_ROLES_KEY, roles);

export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT_RULE_KEY, rule);
