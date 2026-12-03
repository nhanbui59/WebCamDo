'use client';

import { BRAND_446 } from '@webcamdo/contracts';
import './globals.css';

export default function PortalGlobalError({
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen items-center justify-center bg-[var(--bank-canvas)] p-6 text-[#0F172A]">
        <div className="bank-card max-w-lg p-7 text-center">
          <h1 className="text-2xl font-extrabold text-[#0F172A]">
            Cổng dịch vụ đang khôi phục hiển thị
          </h1>
          <p className="mt-2.5 text-base leading-[1.55] text-[#4F566B]">
            Quý khách vui lòng nhấn nút bên dưới để tải lại hoặc gọi trực tiếp Hotline{' '}
            <a
              href={BRAND_446.hotlineTelHref}
              className="bank-focus inline-flex min-h-[44px] items-center font-extrabold text-[var(--bank-red)] underline underline-offset-2 tabular-nums"
            >
              {BRAND_446.hotlinePrimary}
            </a>
            .
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="bank-btn bank-btn-primary bank-focus mt-5"
          >
            <span>Tải lại ứng dụng</span>
          </button>
        </div>
      </body>
    </html>
  );
}
