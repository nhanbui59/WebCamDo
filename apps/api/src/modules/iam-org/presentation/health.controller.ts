import { Controller, Get, Inject } from '@nestjs/common';
import type { ClockProvider } from '@webcamdo/financial-engine';
import { CLOCK_PROVIDER } from '../../../common/clock/clock.provider';
import { Public } from '../../../common/guards/auth.decorators';

@Controller('health')
export class HealthController {
  public constructor(@Inject(CLOCK_PROVIDER) private readonly clock: ClockProvider) {}

  @Public()
  @Get()
  public checkHealth(): {
    ok: true;
    status: 'ok';
    service: '@webcamdo/api';
    releaseId: string;
    timestampIso: string;
  } {
    return {
      ok: true,
      status: 'ok',
      service: '@webcamdo/api',
      releaseId: process.env.CAMDO446_RELEASE_ID?.trim() || 'dev',
      timestampIso: this.clock.now().toISOString(),
    };
  }
}
