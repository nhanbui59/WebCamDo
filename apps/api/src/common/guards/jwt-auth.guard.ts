import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedStaffProfileDto, StaffRole } from '@webcamdo/contracts';
import type { RequestTenantContext } from '../context/request-context';
import { verifyStaffJwt, type VerifiedStaffJwtPayload } from '../security/crypto-vault';
import { StaffAuthService } from '../../modules/iam-org/application/staff-auth.service';
import { IS_PUBLIC_ROUTE_KEY, REQUIRED_STAFF_ROLES_KEY } from './auth.decorators';

export interface AuthenticatedHttpRequest {
  headers?: Record<string, string | string[] | undefined>;
  staff?: VerifiedStaffJwtPayload;
  tenantContext?: RequestTenantContext;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  public constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(StaffAuthService) private readonly staffAuthService?: StaffAuthService,
  ) {}

  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    const traceId = randomUUID();

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      const optionalAuthRaw = req.headers?.['authorization'];
      const optionalAuth = Array.isArray(optionalAuthRaw) ? optionalAuthRaw[0] : optionalAuthRaw;
      if (optionalAuth && optionalAuth.startsWith('Bearer ')) {
        const optToken = optionalAuth.slice('Bearer '.length).trim();
        const optStaff = verifyStaffJwt(optToken);
        if (
          optStaff &&
          (!this.staffAuthService ||
            (this.staffAuthService.hasActiveStaffProfile(optStaff.staffCode) &&
              !this.staffAuthService.isTokenRevoked(
                optStaff.staffCode,
                optStaff.tokenVersion,
                optStaff.jti,
              )))
        ) {
          req.staff = optStaff;
          req.tenantContext = {
            traceId,
            actorType: 'STAFF',
            actorId: optStaff.staffCode,
            staffRole: optStaff.role,
            activeBranchId: optStaff.homeBranchId,
            accessibleBranchIds: optStaff.accessibleBranchIds,
          };
          return true;
        }
      }

      req.tenantContext = {
        traceId,
        actorType: 'CUSTOMER',
        actorId: 'PUBLIC',
        accessibleBranchIds: [],
      };
      return true;
    }

    const authHeaderRaw = req.headers?.['authorization'];
    const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Yêu cầu đăng nhập nhân sự Cầm Đồ Thảo Ty (thiếu Bearer token hợp lệ).',
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const staff = verifyStaffJwt(token);
    if (!staff) {
      throw new UnauthorizedException(
        'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
      );
    }

    if (this.staffAuthService) {
      if (!this.staffAuthService.hasActiveStaffProfile(staff.staffCode)) {
        throw new UnauthorizedException(
          'Hồ sơ nhân sự không tồn tại hoặc đã ngừng kích hoạt.',
        );
      }
      if (this.staffAuthService.isTokenRevoked(staff.staffCode, staff.tokenVersion, staff.jti)) {
        throw new UnauthorizedException(
          'Phiên đăng nhập đã bị thu hồi hoặc hết hiệu lực. Vui lòng đăng nhập lại.',
        );
      }
    }

    const requiredRoles = this.reflector.getAllAndOverride<readonly StaffRole[] | undefined>(
      REQUIRED_STAFF_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(staff.role)) {
      throw new ForbiddenException(
        `Vai trò "${staff.role}" không được phép thực hiện nghiệp vụ này.`,
      );
    }

    req.staff = staff;
    req.tenantContext = {
      traceId,
      actorType: 'STAFF',
      actorId: staff.staffCode,
      staffRole: staff.role,
      activeBranchId: staff.homeBranchId,
      accessibleBranchIds: staff.accessibleBranchIds,
    };
    return true;
  }
}
