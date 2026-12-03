import { ValidationPipe, type INestApplication } from '@nestjs/common';

export const DEFAULT_ALLOWED_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
];

const MUTATION_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function resolveAllowedCorsOrigins(): Set<string> {
  const configured = process.env.CORS_ALLOWED_ORIGINS?.trim();
  if (configured && configured.length > 0) {
    return new Set(
      configured
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    );
  }
  return new Set(DEFAULT_ALLOWED_CORS_ORIGINS);
}

export function configureHttpApp(app: INestApplication): void {
  const allowedOrigins = resolveAllowedCorsOrigins();

  // Security headers + anti-form-CSRF Content-Type gate + prototype key hygiene
  app.use(
    (
      req: {
        method?: string;
        headers?: Record<string, string | string[] | undefined>;
        body?: unknown;
      },
      res: {
        setHeader: (name: string, value: string) => void;
        removeHeader?: (name: string) => void;
        status?: (code: number) => { json: (payload: unknown) => void };
      },
      next: () => void,
    ) => {
      res.removeHeader?.('X-Powered-By');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Cache-Control', 'no-store');
      if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }

      const method = (req.method ?? 'GET').toUpperCase();
      if (MUTATION_METHODS.has(method)) {
        const rawCt = req.headers?.['content-type'];
        const contentType = (Array.isArray(rawCt) ? rawCt[0] : rawCt)?.trim();
        // Block <form> application/x-www-form-urlencoded, multipart/form-data, text/plain CSRF
        if (contentType && !/^application\/json\b/i.test(contentType)) {
          res.status?.(415).json({
            statusCode: 415,
            error: 'Unsupported Media Type',
            message: 'Cổng API chỉ chấp nhận định dạng application/json cho tác vụ ghi.',
          });
          return;
        }
      }

      if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
        const obj = req.body as Record<string, unknown>;
        if (Object.prototype.hasOwnProperty.call(obj, '__proto__')) {
          Reflect.deleteProperty(obj, '__proto__');
        }
        if (Object.prototype.hasOwnProperty.call(obj, 'prototype')) {
          Reflect.deleteProperty(obj, 'prototype');
        }
      }

      next();
    },
  );

  // Strict exact-match CORS allowlist: NO tunnel/LAN regex reflection, NO Error thrown (returns clean non-CORS response instead of 500)
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'Idempotency-Key',
      'X-Idempotency-Key',
      'X-VietQr-Signature',
      'X-VietQr-Suspense-Mode',
      'X-Suspense-Mode',
    ],
  });

  app.setGlobalPrefix('api/v1');

  // Strict ValidationPipe: reject unknown fields (`forbidNonWhitelisted: true`) & disable float-to-string implicit coercion
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );
}
