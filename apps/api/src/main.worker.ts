import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EodOverdueWorkerService } from './common/outbox/eod-overdue.worker';
import { AppWorkerModule } from './worker.module';

/**
 * Runtime Entrypoint 2: Isolated Background Worker Process (No HTTP Port Exposed)
 * Runs periodic EOD overdue contract lifecycle transitions, stale lead expiration,
 * and 15-minute liquidation hold cleanup.
 */
async function bootstrapWorker(): Promise<void> {
  const logger = new Logger('CamDo446WorkerBootstrap');
  const workerContext = await NestFactory.createApplicationContext(AppWorkerModule, {
    bufferLogs: true,
  });
  // createApplicationContext never calls listen, so buffered boot logs must be flushed explicitly.
  workerContext.flushLogs();

  workerContext.enableShutdownHooks();
  const eodWorker = workerContext.get(EodOverdueWorkerService);
  const intervalMs = Number(process.env.WORKER_SWEEP_INTERVAL_MS ?? 5 * 60_000);
  eodWorker.startSchedule(intervalMs);
  logger.log(`Cầm Đồ Thảo Ty Background EOD Worker started (sweep interval: ${intervalMs}ms)`);
}

bootstrapWorker().catch((err: unknown) => {
  // Fail loudly so the process supervisor (systemd Restart=always) restarts us.
  // eslint-disable-next-line no-console
  console.error('[CamDo446WorkerBootstrap] fatal:', err);
  process.exit(1);
});
