'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function PosErrorBoundary({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    console.error('[POS UI Boundary]', error);
  }, [error]);

  return (
    <div className="bank-card mx-auto my-10 max-w-xl p-6 sm:p-8 text-[#0F172A]">
      <div className="flex items-start gap-3.5">
        <div className="bank-tint-sq is-red">
          <AlertTriangle className="h-6 w-6 shrink-0" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
            Gián đoạn hiển thị màn hình nghiệp vụ POS
          </h1>
          <p className="mt-1.5 text-[15px] leading-relaxed text-[#47546A]">
            Đã xảy ra lỗi ngoài dự kiến khi hiển thị dữ liệu tại quầy. Sổ Cái Kép và Hợp đồng trên
            Core API vẫn an toàn tuyệt đối.
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="bank-btn bank-btn-primary bank-focus"
        >
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span>Tải lại màn hình</span>
        </button>
        <Link
          href="/"
          className="bank-btn bank-btn-ghost bank-focus"
        >
          <span>Về Tổng quan Quầy PGD</span>
        </Link>
      </div>
    </div>
  );
}
