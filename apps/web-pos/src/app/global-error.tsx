'use client';

import { Be_Vietnam_Pro } from 'next/font/google';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export default function PosGlobalError({
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-screen bg-[var(--bank-canvas)] p-6 font-sans text-[#0F172A] antialiased flex items-center justify-center">
        <div className="bank-card w-full max-w-lg p-6 sm:p-8">
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
            Hệ thống POS tạm thời gián đoạn hiển thị
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#47546A]">
            Vui lòng làm mới phiên làm việc hoặc kiểm tra kết nối mạng nội bộ tới Cầm Đồ Thảo Ty.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => reset()}
              className="bank-btn bank-btn-primary bank-focus"
            >
              <span>Khởi động lại giao diện POS</span>
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
