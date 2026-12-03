import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import type { AuthenticatedHttpRequest } from '../guards/jwt-auth.guard';

interface AuditHttpReq extends AuthenticatedHttpRequest {
  method?: string;
  originalUrl?: string;
  url?: string;
}

interface AuditHttpRes {
  statusCode?: number;
}

/**
 * Structured PII-free HTTP audit logger.
 * Records traceId, actorType, actorId, staffRole, method, path, statusCode, and latencyMs.
 */
@Injectable()
export class AuditLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('AuditTrail');

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_AUDIT_LOG_IN_TEST !== 'true') {
      return next.handle();
    }

    const startedAt = Date.now();
    const http = context.switchToHttp();
    const req = http.getRequest<AuditHttpReq>();
    const res = http.getResponse<AuditHttpRes>();

    const logEntry = (statusOverride?: number): void => {
      const rawUrl = req.originalUrl ?? req.url ?? '/';
      // Strip query string values that might carry sensitive search filters
      const cleanPath = rawUrl.split('?')[0] ?? '/';
      if (cleanPath === '/api/v1/health') {
        return;
      }
      const ctx = req.tenantContext;
      const payload = {
        traceId: ctx?.traceId ?? 'untraced',
        actorType: ctx?.actorType ?? 'ANONYMOUS',
        actorId: ctx?.actorId ?? 'UNKNOWN',
        ...(ctx?.staffRole ? { staffRole: ctx.staffRole } : {}),
        method: req.method ?? 'GET',
        path: cleanPath,
        statusCode: statusOverride ?? res.statusCode ?? 200,
        durationMs: Date.now() - startedAt,
      };
      this.logger.log(JSON.stringify(payload));
    };

    return next.handle().pipe(
      tap({
        next: () => logEntry(),
        error: (err: { status?: number; getStatus?: () => number }) => {
          const status =
            typeof err?.getStatus === 'function'
              ? err.getStatus()
              : typeof err?.status === 'number'
                ? err.status
                : 500;
          logEntry(status);
        },
      }),
    );
  }
}
