'use client';

import { useEffect, useState } from 'react';
import {
  AppraisalMode,
  LeadStatus,
  type AppraisalMode as AppraisalModeType,
  type LeadStatus as LeadStatusType,
} from '@webcamdo/contracts';
import type { PosBadgeStyle } from '@webcamdo/ui/pos';
import { AlertTriangle, Building2, CheckCircle2, Clock, MapPin } from 'lucide-react';

const FALLBACK_POS_BADGE: PosBadgeStyle = {
  label: 'Đang cập nhật',
  tone: 'slate',
  bgHex: '#F1F5F9',
  textHex: '#334155',
  borderHex: '#CBD5E1',
};

export function PosStatusBadge({
  badge,
  className = '',
}: {
  readonly badge: PosBadgeStyle | undefined | null;
  readonly className?: string;
}) {
  const resolved = badge ?? FALLBACK_POS_BADGE;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-sm font-bold whitespace-nowrap ${className}`}
      style={{
        backgroundColor: resolved.bgHex,
        color: resolved.textHex,
        borderColor: resolved.borderHex,
      }}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: resolved.textHex }}
      />
      {resolved.label}
    </span>
  );
}

export function AppraisalModeBadge({ mode }: { readonly mode: AppraisalModeType }) {
  if (mode === AppraisalMode.DOORSTEP) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-sm font-bold text-amber-800 whitespace-nowrap">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-700" />
        Tận nơi
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-bold text-[#0F3D91] whitespace-nowrap">
      <Building2 className="h-3.5 w-3.5 shrink-0 text-[#0F3D91]" />
      Tại PGD
    </span>
  );
}

/**
 * Computes remaining SLA milliseconds strictly from authoritative server `slaDeadlineIso`
 * (falling back to `createdAtIso + 3 min` only if `slaDeadlineIso` is malformed),
 * keeping badge urgency 100% consistent with lead row highlighting.
 */
export function computeRemainingLeadSlaMs(
  slaDeadlineIso: string,
  createdAtIso: string,
  nowMs: number,
): number {
  const serverDeadlineMs = Date.parse(slaDeadlineIso);
  if (Number.isFinite(serverDeadlineMs)) {
    return serverDeadlineMs - nowMs;
  }
  const createdMs = Date.parse(createdAtIso);
  if (Number.isFinite(createdMs)) {
    return createdMs + 3 * 60_000 - nowMs;
  }
  return 0;
}

export function SlaCountdownTimer({
  slaDeadlineIso,
  createdAtIso,
  status,
  nowMsOverride,
}: {
  readonly slaDeadlineIso: string;
  readonly createdAtIso: string;
  readonly status: LeadStatusType;
  readonly nowMsOverride?: number | undefined;
}) {
  const [internalNowMs, setInternalNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (status !== LeadStatus.NEW || nowMsOverride !== undefined) {
      return;
    }
    setInternalNowMs(Date.now());
    const timer = setInterval(() => {
      setInternalNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [status, nowMsOverride]);

  // Stop SLA countdown immediately once status !== NEW
  if (status === LeadStatus.CONVERTED) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-800 tabular-nums whitespace-nowrap">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Đã lập HĐ
      </span>
    );
  }

  if (status === LeadStatus.CLAIMED) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-bold text-[#0F3D91] tabular-nums whitespace-nowrap">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Đã tiếp nhận
      </span>
    );
  }

  if (status === LeadStatus.EXPIRED) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-[#FEE2E2] px-2.5 py-1 text-sm font-bold text-[#991B1B] tabular-nums whitespace-nowrap">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        Quá hạn SLA
      </span>
    );
  }

  const effectiveNowMs =
    nowMsOverride !== undefined && nowMsOverride > 0 ? nowMsOverride : internalNowMs;

  if (effectiveNowMs === null) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-sm font-bold text-[#B45309] tabular-nums whitespace-nowrap">
        <Clock className="h-4 w-4 shrink-0" />
        SLA 03:00
      </span>
    );
  }

  const remainingMs = computeRemainingLeadSlaMs(slaDeadlineIso, createdAtIso, effectiveNowMs);
  const remainingSec = Math.floor(remainingMs / 1000);

  if (remainingSec <= 0) {
    const overdueSec = Math.abs(remainingSec);
    const overMins = Math.floor(overdueSec / 60);
    const overSecs = overdueSec % 60;
    const overdueDetail =
      overMins > 59
        ? 'Quá hạn SLA'
        : `Quá SLA (-${String(overMins).padStart(2, '0')}:${String(overSecs).padStart(2, '0')})`;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-[#FEE2E2] px-2.5 py-1 text-sm font-bold text-[#991B1B] tabular-nums whitespace-nowrap">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {overdueDetail}
      </span>
    );
  }

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isUrgent = remainingMs < 60_000;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-sm font-bold tabular-nums whitespace-nowrap ${
        isUrgent
          ? 'border-red-300 bg-red-50 text-[#991B1B]'
          : 'border-amber-300 bg-amber-50 text-[#B45309]'
      }`}
    >
      <Clock className="h-4 w-4 shrink-0" />
      SLA {formatted}
    </span>
  );
}
