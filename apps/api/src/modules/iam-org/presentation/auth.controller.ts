import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type {
  AuthenticatedStaffProfileDto,
  StaffLoginRequestDto,
  StaffLoginResponseDto,
} from '@webcamdo/contracts';
import { Public, RateLimit } from '../../../common/guards/auth.decorators';
import type { AuthenticatedHttpRequest } from '../../../common/guards/jwt-auth.guard';
import { resolveClientKey, type HttpReqLike } from '../../../common/guards/rate-limit.guard';
import { StaffAuthService } from '../application/staff-auth.service';

export class StaffLoginBodyDto implements StaffLoginRequestDto {
  @IsString({ message: 'Mã nhân viên phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Vui lòng nhập mã nhân viên.' })
  @Matches(/\S/, { message: 'Mã nhân viên không được chỉ chứa khoảng trắng.' })
  @MaxLength(32, { message: 'Mã nhân viên tối đa 32 ký tự.' })
  public staffCode!: string;

  @IsString({ message: 'Mật khẩu phải là chuỗi ký tự.' })
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự.' })
  @MaxLength(128, { message: 'Mật khẩu tối đa 128 ký tự.' })
  public password!: string;
}

export class StaffChangePasswordBodyDto {
  @IsString({ message: 'Mật khẩu hiện tại phải là chuỗi ký tự.' })
  @MinLength(6, { message: 'Mật khẩu hiện tại phải có ít nhất 6 ký tự.' })
  @MaxLength(128, { message: 'Mật khẩu hiện tại tối đa 128 ký tự.' })
  public currentPassword!: string;

  @IsString({ message: 'Mật khẩu mới phải là chuỗi ký tự.' })
  @MinLength(12, { message: 'Mật khẩu mới phải từ 12 ký tự trở lên.' })
  @MaxLength(128, { message: 'Mật khẩu mới tối đa 128 ký tự.' })
  public newPassword!: string;
}

@Controller('auth')
export class AuthController {
  public constructor(
    @Inject(StaffAuthService) private readonly staffAuthService: StaffAuthService,
  ) {}

  @Public()
  @RateLimit({ bucket: 'auth-login', maxRequests: 30, windowMs: 15 * 60_000 })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  public async login(
    @Body() body: StaffLoginBodyDto,
    @Req() req: HttpReqLike,
  ): Promise<StaffLoginResponseDto> {
    return this.staffAuthService.login(body, resolveClientKey(req));
  }

  @Get('me')
  public getMe(@Req() req: AuthenticatedHttpRequest): AuthenticatedStaffProfileDto {
    if (!req.staff) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    }
    const { id, staffCode, fullName, role, homeBranchId, accessibleBranchIds } = req.staff;
    const mustChangePassword = this.staffAuthService.mustChangePassword(staffCode);
    return {
      id,
      staffCode,
      fullName,
      role,
      homeBranchId,
      accessibleBranchIds,
      mustChangePassword,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  public async logout(
    @Req() req: AuthenticatedHttpRequest,
  ): Promise<{ ok: boolean; message: string }> {
    if (!req.staff) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    }
    await this.staffAuthService.revokeSingleSession(
      req.staff.staffCode,
      req.staff.jti,
      req.staff.exp,
    );
    return {
      ok: true,
      message: 'Đăng xuất thành công. Phiên làm việc hiện tại đã bị thu hồi.',
    };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  public async logoutAll(
    @Req() req: AuthenticatedHttpRequest,
  ): Promise<{ ok: boolean; message: string }> {
    if (!req.staff) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    }
    await this.staffAuthService.revokeStaffSessions(req.staff.staffCode);
    return {
      ok: true,
      message: 'Đã thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị.',
    };
  }

  @RateLimit({ bucket: 'auth-change-password', maxRequests: 15, windowMs: 15 * 60_000 })
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  public async changePassword(
    @Req() req: AuthenticatedHttpRequest,
    @Body() body: StaffChangePasswordBodyDto,
  ): Promise<{ ok: boolean; message: string }> {
    if (!req.staff) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    }
    await this.staffAuthService.changePassword(
      req.staff.staffCode,
      body.currentPassword,
      body.newPassword,
    );
    return {
      ok: true,
      message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.',
    };
  }
}
