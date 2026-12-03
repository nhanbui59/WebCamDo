import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';

export default function PosNotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-10 sm:py-16">
      <div className="bank-card p-6 sm:p-8">
        <p className="text-sm font-bold text-[var(--bank-navy)] tabular-nums">
          Mã trạng thái 404 — Phân hệ không tồn tại
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-[-0.02em] text-[#0F172A] leading-[1.25]">
          Không tìm thấy màn hình nghiệp vụ
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-[#47546A]">
          Đường dẫn nội bộ không hợp lệ hoặc đã được chuyển sang phân hệ khác trên hệ thống POS &amp; ERP Cầm Đồ Thảo Ty.
        </p>

        <div className="mt-6 flex flex-col sm:flex-row flex-wrap gap-3">
          <Link
            href="/"
            className="bank-btn bank-btn-primary bank-focus"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Về Hàng đợi Lead &amp; SLA</span>
          </Link>
          <Link
            href="/contracts"
            className="bank-btn bank-btn-ghost bank-focus"
          >
            <FileText className="h-4 w-4 shrink-0 text-[var(--bank-navy)]" />
            <span>Quản lý Hợp đồng &amp; Gia hạn</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
