'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BRAND_446 } from '@webcamdo/contracts';
import { loginPosStaff } from '@/lib/pos-api';
import { usePosSession } from '@/components/pos-session-context';
import { AlertCircle, CheckCircle2, LockKeyhole, LogIn, PhoneCall, ShieldCheck } from 'lucide-react';

/**
 * Hardened post-login internal redirect validator:
 * Blocks `//`, `/\`, `%5c`, `%2f`, control chars, and external origins.
 */
function resolveSafeRedirect(nextParam: string | null): string {
  if (!nextParam) {
    return '/';
  }
  const trimmed = nextParam.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/login') ||
    /[\\\u0000-\u0020\u007F]/.test(trimmed) ||
    /%5c|%2f|%00|%09|%0a|%0d/i.test(trimmed)
  ) {
    return '/';
  }
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base || parsed.pathname.startsWith('/login')) {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

function PosStaffLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuthenticatedStaff } = usePosSession();

  const [staffCode, setStaffCode] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pwChangedNotice = searchParams.get('pwChanged') === '1';
  const sessionExpiredNotice = searchParams.get('expired') === '1';

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);

    const normalizedCode = staffCode.trim().toUpperCase();
    if (!normalizedCode || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ Mã nhân sự và Mật khẩu nội bộ.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginPosStaff({
        staffCode: normalizedCode,
        password,
      });
      setAuthenticatedStaff(res.staff);
      const target = resolveSafeRedirect(searchParams.get('next'));
      router.replace(target);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể xác thực tài khoản. Vui lòng kiểm tra kết nối mạng nội bộ.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bank-canvas)] px-4 py-8 sm:py-12 flex flex-col justify-center">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="bank-card overflow-hidden">
          <div
            className="relative overflow-hidden px-6 py-6 text-white"
            style={{
              background:
                'radial-gradient(52% 68% at 86% 8%, rgba(46, 144, 250, 0.2) 0%, rgba(46, 144, 250, 0) 62%), radial-gradient(60% 78% at 6% 100%, rgba(15, 61, 145, 0.55) 0%, rgba(15, 61, 145, 0) 66%), linear-gradient(168deg, #12307c 0%, var(--bank-navy-deep) 74%)',
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px)',
                backgroundSize: '44px 44px',
                maskImage: 'radial-gradient(72% 88% at 60% 0%, #000 0%, transparent 78%)',
                WebkitMaskImage: 'radial-gradient(72% 88% at 60% 0%, #000 0%, transparent 78%)',
              }}
            />
            <div className="relative min-w-0">
              <h1 className="text-xl font-extrabold tracking-tight leading-snug">
                {BRAND_446.brandName} POS &amp; ERP
              </h1>
              <p className="mt-1 text-sm font-medium text-[#C7D6F5] leading-snug">
                {BRAND_446.headquartersAddress} • Nghiệp vụ nội bộ
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                Đăng nhập ca trực nghiệp vụ
              </h2>
              <p className="mt-1 text-sm text-[#47546A] leading-relaxed">
                Sử dụng tài khoản nhân sự được cấp phát để truy cập nghiệp vụ theo đúng phạm vi Phòng Giao Dịch.
              </p>
            </div>

            {pwChangedNotice && !errorMsg && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900"
              >
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" />
                <span>Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.</span>
              </div>
            )}

            {sessionExpiredNotice && !pwChangedNotice && !errorMsg && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
              >
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-[#B45309]" />
                <span>
                  Phiên ca trực trước đã hết hạn hoặc bị thu hồi. Sau khi đăng nhập lại, bạn sẽ quay
                  về màn hình đang thao tác.
                </span>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-[#991B1B]"
              >
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="pos-login-code"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Mã nhân sự *
                </label>
                <input
                  id="pos-login-code"
                  type="text"
                  required
                  maxLength={32}
                  autoComplete="username"
                  value={staffCode}
                  onChange={(e) => setStaffCode(e.target.value)}
                  placeholder="Nhập mã nhân sự được cấp"
                  className="pos-input bank-focus min-h-[46px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F172A] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-login-password"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Mật khẩu xác thực ca trực *
                </label>
                <input
                  id="pos-login-password"
                  type="password"
                  required
                  maxLength={128}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu nội bộ"
                  className="pos-input bank-focus min-h-[46px] w-full rounded-xl border border-[var(--bank-line-strong)] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="bank-btn bank-btn-primary bank-focus min-h-[46px] w-full disabled:opacity-60"
              >
                <LogIn className="h-5 w-5 shrink-0" />
                <span>{isSubmitting ? 'Đang xác thực ca trực...' : 'Đăng nhập Hệ thống POS'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bank-line)] pt-4 text-sm text-[#47546A] tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Kết nối nội bộ bảo mật
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--bank-navy)]">
                <PhoneCall className="h-4 w-4 shrink-0" />
                Hỗ trợ kỹ thuật: {BRAND_446.hotlinePrimary}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-sm text-[#475569]">
          <LockKeyhole className="h-4 w-4 shrink-0" />
          <span>{BRAND_446.legalEntity} — Hệ thống nội bộ có ghi nhật ký kiểm toán</span>
        </p>
      </div>
    </div>
  );
}

export default function PosLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--bank-canvas)] flex items-center justify-center p-6 text-base font-semibold text-[#47546A]">
          Đang tải cổng xác thực nhân sự {BRAND_446.brandName} POS...
        </div>
      }
    >
      <PosStaffLoginForm />
    </Suspense>
  );
}
