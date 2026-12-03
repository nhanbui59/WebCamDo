'use client';

import { BRAND_446 } from '@webcamdo/contracts';

export default function PortalErrorBoundary({
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <h1 className="text-2xl font-extrabold text-[#0F172A]">
        Trang tạm thời gặp gián đoạn hiển thị
      </h1>
      <p className="mt-2.5 text-base leading-[1.55] text-[#4F566B]">
        Kết nối tới trang hiện tại đang bị gián đoạn. Quý khách vui lòng bấm tải lại trang hoặc gọi
        trực tiếp Hotline{' '}
        <a
          href={BRAND_446.hotlineTelHref}
          className="bank-focus inline-flex min-h-[44px] items-center font-extrabold text-[var(--bank-red)] underline underline-offset-2 tabular-nums"
        >
          {BRAND_446.hotlinePrimary}
        </a>{' '}
        để được chuyên viên {BRAND_446.brandName} hỗ trợ ngay.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="bank-btn bank-btn-primary bank-focus mt-6"
      >
        <span>Thử tải lại trang</span>
      </button>
    </div>
  );
}
