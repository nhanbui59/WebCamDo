import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppHttpModule } from './app.module';
import { configureHttpApp } from './common/http/configure-http-app';

/**
 * Runtime Entrypoint 1: Synchronous HTTP API & Webhook Gateway
 * Serves:
 * - /api/v1/health, /api/v1/branches, /api/v1/catalog/*, /api/v1/leads/*, /api/v1/liquidation/*
 * - /api/v1/portal/* (Customer Self-Service Lookup & VietQR Settlement)
 * - /api/v1/pos/* (Branch POS, Vault Custody, Double-Entry Ledger & ANTT ĐK13)
 */
async function bootstrapHttp(): Promise<void> {
  const logger = new Logger('CamDo446HttpBootstrap');
  const app = await NestFactory.create(AppHttpModule, {
    rawBody: true,
    bufferLogs: true,
  });

  configureHttpApp(app);
  app.enableShutdownHooks();

  const port = Number(process.env.API_HTTP_PORT ?? 4000);
  const bindHost = process.env.API_BIND_HOST?.trim() || '127.0.0.1';
  await app.listen(port, bindHost);
  logger.log(`Cầm Đồ Thảo Ty Core Lending API listening on http://${bindHost}:${port}/api/v1`);
}

void bootstrapHttp();
