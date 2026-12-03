import type { Provider } from '@nestjs/common';
import { SystemClock, type ClockProvider } from '@webcamdo/financial-engine';

export const CLOCK_PROVIDER = Symbol.for('CLOCK_PROVIDER');

export const SystemClockProvider: Provider<ClockProvider> = {
  provide: CLOCK_PROVIDER,
  useFactory: () => new SystemClock(),
};
