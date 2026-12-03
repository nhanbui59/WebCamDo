import { randomUUID } from 'node:crypto';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { requestContextStorage, type RequestTenantContext } from '../context/request-context';
import type { AuthenticatedHttpRequest } from './jwt-auth.guard';

@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    const ctx: RequestTenantContext = req.tenantContext ?? {
      traceId: randomUUID(),
      actorType: 'CUSTOMER',
      actorId: 'ANONYMOUS',
      accessibleBranchIds: [],
    };

    return new Observable((subscriber) => {
      return requestContextStorage.run(ctx, () => {
        const sub = next.handle().subscribe({
          next: (val) => subscriber.next(val),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
        return () => sub.unsubscribe();
      });
    });
  }
}
