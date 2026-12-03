import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Injectable,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  StaffRole,
  type SimulateVietQrSettlementResponseDto,
  type VietQrSuspenseAckResponseDto,
} from '@webcamdo/contracts';
import { Public, RateLimit, Roles } from '../../../common/guards/auth.decorators';
import type { AuthenticatedHttpRequest } from '../../../common/guards/jwt-auth.guard';
import { verifyVietQrWebhookSignature } from '../../../common/security/crypto-vault';
import { PaymentVietQrService } from '../application/payment-vietqr.service';
import { SimulateVietQrSettlementBodyDto } from './vietqr-request.dto';

interface RawBodyHttpRequest extends AuthenticatedHttpRequest {
  rawBody?: Buffer;
}

/**
 * Verifies Napas/Bank HMAC-SHA256 signature on raw unparsed request bytes BEFORE NestJS `ValidationPipe`
 * inspects or leaks DTO validation errors to unauthenticated callers.
 */
@Injectable()
export class VietQrWebhookSignatureGuard implements CanActivate {
  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RawBodyHttpRequest>();
    const rawSig = req.headers?.['x-vietqr-signature'];
    const signature = Array.isArray(rawSig) ? rawSig[0] : rawSig;
    if (
      !Buffer.isBuffer(req.rawBody) ||
      req.rawBody.length === 0 ||
      !verifyVietQrWebhookSignature(req.rawBody, signature)
    ) {
      throw new UnauthorizedException(
        'Chữ ký xác thực Webhook VietQR (HMAC-SHA256) không hợp lệ hoặc bị thiếu.',
      );
    }
    return true;
  }
}

@Controller()
export class PaymentVietQrController {
  public constructor(
    @Inject(PaymentVietQrService) private readonly paymentVietQrService: PaymentVietQrService,
  ) {}

  /**
   * Accepts `Record<string, unknown>` so global `forbidNonWhitelisted: true` never
   * rejects extra provider fields sent by Casso / SePay / MBBank (`gateway`, `transactionDate`,
   * `referenceCode`, `subAccount`), while strictly validating all required settlement fields!
   */
  @Public()
  @RateLimit({ bucket: 'vietqr-webhook', maxRequests: 60, windowMs: 60_000 })
  @UseGuards(VietQrWebhookSignatureGuard)
  @Post('webhooks/vietqr')
  @HttpCode(HttpStatus.OK)
  public async handleSignedBankWebhook(
    @Body() rawPayload: Record<string, unknown>,
    @Headers('x-vietqr-suspense-mode') vietQrSuspenseHeader?: string,
    @Headers('x-suspense-mode') shortSuspenseHeader?: string,
  ): Promise<SimulateVietQrSettlementResponseDto | VietQrSuspenseAckResponseDto> {
    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
      throw new BadRequestException('Nội dung JSON Webhook VietQR không hợp lệ.');
    }

    const dtoInstance = plainToInstance(SimulateVietQrSettlementBodyDto, rawPayload, {
      enableImplicitConversion: false,
    });
    const errors = validateSync(dtoInstance, {
      whitelist: true,
      forbidNonWhitelisted: false,
    });
    if (errors.length > 0) {
      const messages = errors.flatMap((e) =>
        e.constraints ? Object.values(e.constraints) : [`Trường ${e.property} không hợp lệ.`],
      );
      throw new BadRequestException(messages);
    }

    const suspenseFlag = (vietQrSuspenseHeader ?? shortSuspenseHeader ?? '')
      .trim()
      .toLowerCase();
    const recordSuspenseOnReject =
      suspenseFlag === 'true' ||
      suspenseFlag === '1' ||
      process.env.VIETQR_WEBHOOK_SUSPENSE_MODE === 'true';

    return this.paymentVietQrService.settleBankWebhookWithOptionalSuspense(dtoInstance, {
      source: 'BANK_WEBHOOK',
      actorStaffCode: 'SYSTEM_WEBHOOK',
      recordSuspenseOnReject,
    });
  }

  /**
   * Internal sandbox/reconciliation simulation tool — strictly locked in production unless
   * `ALLOW_VIETQR_SIMULATE=true` is explicitly enabled, and records full audit provenance.
   */
  @Roles(StaffRole.HO_ACCOUNTANT, StaffRole.SUPER_ADMIN)
  @Post('pos/vietqr/simulate')
  @HttpCode(HttpStatus.OK)
  public async simulateFromPos(
    @Body() body: SimulateVietQrSettlementBodyDto,
    @Req() req: AuthenticatedHttpRequest,
  ): Promise<SimulateVietQrSettlementResponseDto> {
    if (process.env.NODE_ENV !== 'test' && process.env.ALLOW_VIETQR_SIMULATE !== 'true') {
      throw new ForbiddenException(
        'Chức năng mô phỏng đối soát VietQR bị khóa trên môi trường vận hành thật.',
      );
    }
    return this.paymentVietQrService.settleVietQr(body, {
      source: 'POS_SIMULATE',
      actorStaffCode: req.staff?.staffCode ?? 'UNKNOWN_STAFF',
    });
  }
}
