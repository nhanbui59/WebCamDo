'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  PenTool,
  X,
  RotateCcw,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { AssetCategoryCode, BRAND_446 } from '@webcamdo/contracts';
import { triggerQuickLoanPrefill } from '@/lib/quick-loan-events';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

interface CustodyStepItem {
  readonly stepNo: string;
  readonly title: string;
  readonly description: string;
}

const CUSTODY_STEPS = [
  {
    stepNo: '01',
    title: 'Đồng kiểm & Chụp biên bản 6 góc minh bạch',
    description:
      'Ghi nhận chi tiết ngoại quan 6 góc, tình trạng pin, số lần sạc hoặc số ODO thực tế ngay trên biên bản bàn giao có chữ ký hai bên.',
  },
  {
    stepNo: '02',
    title: 'Khách hàng trực tiếp ký chữ ký tươi lên tem vỡ',
    description:
      'Tắt nguồn thiết bị 100%, đặt vào túi chống ẩm và dán tem vỡ định danh mã vạch. Chính tay khách hàng ký đè qua mép tem ngay lúc bàn giao.',
  },
  {
    stepNo: '03',
    title: 'Lưu giữ két sắt 2 lớp & Cam kết đền bù 150%',
    description:
      'Bảo quản tại kho PCCC tự động và két sắt ngân hàng 2 lớp. Bồi hoàn bằng tiền mặt 150% giá trị nếu niêm phong có dấu hiệu cạy mở.',
  },
] as const satisfies readonly CustodyStepItem[];

export function TamperSealShowcase() {
  const [modalOpen, setModalOpen] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);
  const [sealedConfirmed, setSealedConfirmed] = useState(false);
  // 6: lối thoát cho người dùng bàn phím — xác nhận hiểu quy trình thay vì bắt buộc ký canvas.
  const [ackProcess, setAckProcess] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalDialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const strokeColorRef = useRef<string>('#0F3D91');
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  function openSealModal() {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    setSealedConfirmed(false);
    setHasSigned(false);
    setAckProcess(false);
    setModalOpen(true);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        closeButtonRef.current?.focus({ preventScroll: true });
      });
    });
  }

  // Initialize crisp Retina/HiDPI canvas surface + Escape / Tab focus-trap / scroll lock when modal opens
  useEffect(() => {
    if (!modalOpen) {
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus?.();
      }
      previousFocusRef.current = null;
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModalOpen(false);
        return;
      }
      // trap Tab focus inside the seal simulation dialog
      if (event.key !== 'Tab' || !modalDialogRef.current) {
        return;
      }
      const focusables = Array.from(
        modalDialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }
      const current = document.activeElement;
      if (event.shiftKey && (current === first || !modalDialogRef.current.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (current === last || !modalDialogRef.current.contains(current))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const canvas = canvasRef.current;
    if (canvas) {
      // Canvas 2D does not parse CSS custom properties — resolve computed hex/rgb string first
      const resolvedNavy =
        getComputedStyle(canvas).getPropertyValue('--bank-navy').trim() || '#0F3D91';
      strokeColorRef.current = resolvedNavy;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = strokeColorRef.current;
      }
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen]);

  useEffect(() => {
    return () => {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus?.();
        previousFocusRef.current = null;
      }
    };
  }, []);

  function getCanvasCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (sealedConfirmed) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasCoords(e);
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = strokeColorRef.current;
      ctx.fill();
    }
    setHasSigned(true);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || sealedConfirmed) {
      return;
    }
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !lastPointRef.current) {
      return;
    }
    const nextPt = getCanvasCoords(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(nextPt.x, nextPt.y);
    ctx.strokeStyle = strokeColorRef.current;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    lastPointRef.current = nextPt;
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    isDrawingRef.current = false;
    lastPointRef.current = null;
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasSigned(false);
    setSealedConfirmed(false);
    setAckProcess(false);
  }

  return (
    <ScrollReveal>
      <section id="niem-phong-150" className="scroll-mt-28 xl:scroll-mt-44 bg-[var(--bank-canvas)] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Real Vault & Tamper-Evident Seal Inspection Exhibit */}
            <div className="lg:col-span-6">
              <div className="bank-card">
                <div className="flex items-center justify-between gap-3 rounded-t-[19px] bg-[#1a1a1a] px-4 py-3 tabular-nums sm:px-5">
                  <span className="min-w-0 text-[14px] font-bold text-[#D5B35C]">
                    Quy chuẩn niêm phong &amp; két sắt {BRAND_446.brandName}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[14px] font-bold text-[#F5C97B]">
                    Tem vỡ chữ ký tươi
                  </span>
                </div>

                <div className="p-2.5 sm:p-3">
                  <div className="bank-photo relative aspect-[4/3] w-full">
                    <img
                      src="/images/vault-seal.jpg"
                      alt="Túi niêm phong tem vỡ chống bóc bảo quản MacBook và điện thoại cạnh két sắt điện tử"
                      width={1040}
                      height={780}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-center"
                    />
                    <div className="bank-photo-scrim" aria-hidden="true" />
                    <div className="absolute inset-x-0 bottom-0 z-[1] flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3.5 pb-3">
                      <strong className="text-[15px] font-extrabold text-white">
                        Túi niêm phong tem vỡ mã vạch định danh
                      </strong>
                      <span className="whitespace-nowrap text-[14px] font-semibold tabular-nums text-[#F3ECE0]">
                        Tủ chống ẩm 45% • Két K2
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-[var(--bank-line)] px-4 py-3.5 sm:px-5">
                  <p className="text-[14px] leading-relaxed text-[#4F566B]">
                    Tắt nguồn 100% trước khi niêm phong • Chữ ký tươi của chính chủ sở hữu
                    ngay khi bàn giao
                  </p>
                </div>
              </div>
            </div>

            {/* Right Editorial Numbered Security Protocol */}
            <div className="min-w-0 lg:col-span-6">
              <span className="bank-kicker-gold">Tiêu chuẩn lưu giữ tài sản 3 lớp</span>
              <h2 className="mt-2.5 text-balance text-[24px] font-extrabold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[30px]">
                Niêm phong tem vỡ chữ ký tươi &amp; Lưu giữ kho két chuẩn PCCC
              </h2>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[#4F566B] sm:text-base">
                Tắt nguồn 100% trước mặt khách, ký chữ ký tươi đè lên tem vỡ mã vạch và lưu
                giữ trong két sắt PCCC 2 lớp. Cam kết bằng văn bản đền bù 150% giá trị nếu
                niêm phong có dấu hiệu cạy mở.
              </p>

              <div className="mt-6 divide-y divide-[var(--bank-line)] border-y border-[var(--bank-line)]">
                {CUSTODY_STEPS.map((item) => (
                  <div
                    key={item.stepNo}
                    className="flex items-start gap-4 py-4"
                  >
                    <span className="w-8 shrink-0 text-[22px] font-extrabold leading-snug tabular-nums text-[#8B5E00]">
                      {item.stepNo}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-extrabold leading-snug tabular-nums text-[var(--bank-navy-ink)] sm:text-[17px]">
                        Bước {item.stepNo}: {item.title}
                      </h3>
                      <p className="mt-1 text-[15px] leading-normal text-[#4F566B]">
                        {item.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={openSealModal}
                  className="bank-btn bank-btn-primary bank-focus"
                >
                  <PenTool className="h-4 w-4 shrink-0" />
                  <span>Ký thử tem vỡ niêm phong</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerQuickLoanPrefill({
                      assetCategory: AssetCategoryCode.PHONE,
                      estimatedLoanVnd: '25000000',
                    })
                  }
                  className="bank-btn bank-btn-ghost bank-focus"
                >
                  <span>Để lại SĐT hẹn tư vấn</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive HTML5 <canvas> PointerEvents Seal Signing Modal */}
        {modalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="seal-canvas-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/60 p-3 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setModalOpen(false);
              }
            }}
          >
            <div
              ref={modalDialogRef}
              className="bank-reveal relative max-h-[90dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-[20px] border border-[var(--bank-line)] bg-white p-5 shadow-[var(--shadow-pop)] sm:p-6"
            >
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng mô phỏng tem vỡ"
                className="bank-focus absolute right-4 top-4 inline-flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--bank-line)] bg-[#F8FAFC] text-[#4F566B] transition-colors duration-150 hover:bg-[var(--bank-tint)] hover:text-[var(--bank-navy)]"
              >
                <X className="h-5 w-5" />
              </button>

              <h3
                id="seal-canvas-modal-title"
                className="pr-11 text-[19px] font-bold leading-snug text-[var(--bank-navy-ink)] sm:text-xl"
              >
                Mô phỏng ký tươi lên tem vỡ niêm phong {BRAND_446.brandName}
              </h3>
              <p className="mt-1.5 text-[15px] leading-normal text-[#4F566B]">
                Dùng chuột hoặc ngón tay ký thử vào ô chữ ký bên dưới. Khi bàn giao thực tế tại cửa hàng hoặc thẩm định tận nơi, Quý khách ký trực tiếp lên tem vỡ vật lý và đối chiếu đúng nét chữ ký gốc khi nhận lại tài sản.
              </p>

              {/* Simulated Tamper-Evident Security Label */}
              <div className="mt-4 rounded-[16px] border-2 border-dashed border-[#9CC3F8] bg-[var(--bank-tint)] p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--bank-line-strong)] pb-2.5">
                  <span className="min-w-0 text-[14px] font-bold text-[var(--bank-navy)] sm:text-[15px]">
                    Mẫu minh họa tem vỡ chống bóc {BRAND_446.brandName}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[14px] font-bold tabular-nums text-[var(--bank-red)]">
                    #SEAL-TT-MAU
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[14px] tabular-nums text-[#334155]">
                  <span>
                    Lưu giữ: <strong className="whitespace-nowrap text-[#0F172A]">Két K2 • Tủ ẩm 45%</strong>
                  </span>
                  <span>
                    Cam kết hợp đồng: <strong className="whitespace-nowrap text-[var(--bank-red)]">Đền bù 150%</strong>
                  </span>
                </div>

                {/* Interactive PointerEvents Signature Canvas */}
                <div className="relative mt-3 overflow-hidden rounded-xl border border-[var(--bank-line-strong)] bg-white">
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ touchAction: 'none' }}
                    className="block h-44 w-full cursor-crosshair"
                  />

                  {!hasSigned && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-[15px] font-medium text-[#667085]">
                      Ký thử chữ ký tươi của Quý khách tại đây...
                    </div>
                  )}

                  {sealedConfirmed && (
                    <div className="pointer-events-none absolute right-3 bottom-3 rotate-[-4deg] rounded-lg border-2 border-[var(--bank-red)] bg-white/95 px-3 py-2 text-center shadow-xs tabular-nums">
                      <span className="block text-[14px] font-bold text-[var(--bank-red)]">
                        Mô phỏng khóa tem vỡ
                      </span>
                      <span className="block text-[14px] font-semibold text-[var(--bank-navy)]">
                        Mẫu đối chiếu chữ ký tươi
                      </span>
                    </div>
                  )}
                </div>

                {/* 6: keyboard-friendly acknowledgement — enables confirm without drawing */}
                <label
                  htmlFor="seal-process-ack"
                  className="bank-focus mt-3 flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--bank-line)] bg-white px-3.5 py-2.5"
                >
                  <input
                    id="seal-process-ack"
                    type="checkbox"
                    checked={ackProcess}
                    onChange={(e) => setAckProcess(e.target.checked)}
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer accent-[var(--bank-cobalt)]"
                  />
                  <span className="text-[14px] leading-snug text-[#334155]">
                    Tôi xác nhận đã hiểu quy trình niêm phong tem vỡ — cho phép xác nhận
                    nhanh mà không cần ký trực tiếp (dành cho khách hàng dùng bàn phím).
                  </span>
                </label>
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={clearSignature}
                  className="bank-focus inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--bank-line-strong)] bg-white px-4 py-2 text-[14px] font-semibold text-[#334155] shadow-[var(--shadow-xs)] transition-colors duration-150 hover:border-[var(--bank-cobalt)] hover:text-[var(--bank-navy)] sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>Xóa ký lại</span>
                </button>

                {!sealedConfirmed ? (
                  <button
                    type="button"
                    disabled={!hasSigned && !ackProcess}
                    onClick={() => setSealedConfirmed(true)}
                    className="bank-btn bank-btn-primary bank-focus w-full disabled:opacity-45 sm:w-auto"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Xác nhận mẫu tem vỡ</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      previousFocusRef.current = null;
                      setModalOpen(false);
                      triggerQuickLoanPrefill({
                        assetCategory: AssetCategoryCode.PHONE,
                        estimatedLoanVnd: '28000000',
                        modelName: '',
                      });
                    }}
                    className="bank-btn bank-btn-accent bank-focus w-full sm:w-auto"
                  >
                    <span>Đăng ký cầm cố niêm phong ngay</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </ScrollReveal>
  );
}
