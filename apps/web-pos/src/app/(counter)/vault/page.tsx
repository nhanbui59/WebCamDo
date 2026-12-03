'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CollateralCustodyState,
  ContractStatus,
  StaffRole,
  normalizeAssetCategory,
  type PawnContractDetailDto,
  type UpdateVaultCustodyRequestDto,
} from '@webcamdo/contracts';
import { VndMoney } from '@webcamdo/financial-engine';
import { formatVnd } from '@webcamdo/ui';
import {
  getContractStatusBadge,
  getCustodyStateBadge,
  isClosedContractStatus,
} from '@webcamdo/ui/pos';
import { fetchPosContracts, updateContractVaultCustody } from '@/lib/pos-api';
import {
  ASSET_CATEGORY_LIST,
  compute150PercentInsuranceVnd,
  getAssetCategoryLabel,
} from '@/lib/pos-constants';
import { PosStatusBadge } from '@/components/pos-badge';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileText,
  LockKeyhole,
  PackageCheck,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';

const SAFE_SEAL_BARCODE_REGEX = /^[#A-Za-z0-9_-]{3,64}$/;
const SAFE_VAULT_BAY_REGEX = /^[A-Za-z0-9_\u00C0-\u1EF9-]{2,64}$/;

interface CustodyOption {
  readonly value: CollateralCustodyState;
  readonly label: string;
}

const CUSTODY_OPTIONS: readonly CustodyOption[] = [
  {
    value: CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    label: 'Niêm phong Két sắt PGD',
  },
  {
    value: CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    label: 'Lưu Cà vẹt bản gốc (Khách đi xe)',
  },
  {
    value: CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
    label: 'Đang điều chuyển về Kho Trung tâm HO',
  },
  {
    value: CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    label: 'Lưu trữ Két Trung tâm Hội sở',
  },
  {
    value: CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
    label: 'Đang điều chuyển từ HO về Két PGD',
  },
  {
    value: CollateralCustodyState.RELEASED_TO_CUSTOMER,
    label: 'Đã bàn giao trả khách hàng',
  },
  {
    value: CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
    label: 'Chuyển Kho Thanh lý',
  },
];

const VAULT_MUTATION_ROLES: readonly StaffRole[] = [
  StaffRole.TELLER,
  StaffRole.APPRAISER,
  StaffRole.BRANCH_MANAGER,
  StaffRole.CENTRAL_VAULT_KEEPER,
  StaffRole.SUPER_ADMIN,
];

const VEHICLE_CAVET_ELIGIBLE_CODES = new Set([
  'CAR',
  'MOTORBIKE',
  'CAR_CAVET',
  'MOTORBIKE_CAVET',
  'MOTORBIKE_CUSTODY',
]);

const LIQUIDATION_ELIGIBLE_STATUSES = new Set<ContractStatus>([
  ContractStatus.OVERDUE,
  ContractStatus.PENDING_LIQUIDATION,
  ContractStatus.LIQUIDATING,
]);

const ALLOWED_ACTIVE_CUSTODY_TRANSITIONS: Readonly<
  Record<CollateralCustodyState, ReadonlySet<CollateralCustodyState>>
> = {
  [CollateralCustodyState.REGISTERED]: new Set([
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
  ]),
  [CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET]: new Set([
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.SEALED_AT_BRANCH_VAULT]: new Set([
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET,
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
  ]),
  [CollateralCustodyState.IN_TRANSIT_TO_CENTRAL]: new Set([
    CollateralCustodyState.IN_TRANSIT_TO_CENTRAL,
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.STORED_AT_CENTRAL_VAULT]: new Set([
    CollateralCustodyState.STORED_AT_CENTRAL_VAULT,
    CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
  ]),
  [CollateralCustodyState.IN_TRANSIT_TO_BRANCH]: new Set([
    CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION]: new Set([
    CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION,
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  ]),
  [CollateralCustodyState.RELEASED_TO_CUSTOMER]: new Set(),
};

function getValidCustodyOptionsForContract(
  contract: PawnContractDetailDto,
): readonly CustodyOption[] {
  if (
    contract.status === ContractStatus.LIQUIDATED ||
    contract.status === ContractStatus.CANCELLED ||
    contract.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER
  ) {
    return [];
  }

  if (contract.status === ContractStatus.REDEEMED) {
    const canHandoverAtBranch =
      contract.custodyState === CollateralCustodyState.SEALED_AT_BRANCH_VAULT ||
      contract.custodyState === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET;
    const allowedPostRedeem = canHandoverAtBranch
      ? new Set<CollateralCustodyState>([
          contract.custodyState,
          CollateralCustodyState.RELEASED_TO_CUSTOMER,
        ])
      : new Set<CollateralCustodyState>([
          CollateralCustodyState.IN_TRANSIT_TO_BRANCH,
          CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
        ]);
    return CUSTODY_OPTIONS.filter((opt) => allowedPostRedeem.has(opt.value));
  }

  const allowedSet = ALLOWED_ACTIVE_CUSTODY_TRANSITIONS[contract.custodyState];
  if (!allowedSet) {
    return [];
  }
  const isVehicle = VEHICLE_CAVET_ELIGIBLE_CODES.has(contract.productCode.toUpperCase());
  const isLiquidationEligible = LIQUIDATION_ELIGIBLE_STATUSES.has(contract.status);

  return CUSTODY_OPTIONS.filter((opt) => {
    if (!allowedSet.has(opt.value)) return false;
    if (opt.value === CollateralCustodyState.RELEASED_TO_CUSTOMER) return false;
    if (opt.value === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET && !isVehicle) {
      return false;
    }
    if (
      opt.value === CollateralCustodyState.TRANSFERRED_TO_LIQUIDATION &&
      !isLiquidationEligible
    ) {
      return false;
    }
    return true;
  });
}

function formatShortBranchName(branchName: string): string {
  return branchName.split(/\s*[—–-]\s*/)[0]?.trim() || branchName;
}

function usePosModalDismiss(isOpen: boolean, isBusy: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>('[role="dialog"] [data-modal-autofocus]')
        ?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      opener?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
        return;
      }
      if (event.key === 'Tab') {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, isBusy, onClose]);
}

export default function PosVaultRegistryPage() {
  const { selectedBranchId, activeOperator, isApiLive, reportApiHealth } = usePosSession();

  const canMutateCustody = Boolean(
    activeOperator && VAULT_MUTATION_ROLES.includes(activeOperator.role),
  );

  const [contracts, setContracts] = useState<readonly PawnContractDetailDto[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [custodyFilter, setCustodyFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Request sequence + AbortController across rapid branch switches
  const loadSeqRef = useRef<number>(0);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Custody Audit Modal State
  const [editingContract, setEditingContract] = useState<PawnContractDetailDto | null>(null);
  const [nextCustodyState, setNextCustodyState] = useState<CollateralCustodyState>(
    CollateralCustodyState.SEALED_AT_BRANCH_VAULT,
  );
  const [nextSealBarcode, setNextSealBarcode] = useState<string>('');
  const [nextVaultBay, setNextVaultBay] = useState<string>('');
  const [confirmedHandover, setConfirmedHandover] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [banner, setBanner] = useState<{
    readonly tone: 'success' | 'error';
    readonly message: string;
  } | null>(null);

  // Silent refresh keeps KPIs visible instead of blanking them to "—"
  const loadVaultItems = useCallback(
    async (options?: { readonly silent?: boolean }) => {
      activeAbortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;

      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const res = await fetchPosContracts({ branchId: selectedBranchId }, controller.signal);
        if (controller.signal.aborted || seq !== loadSeqRef.current || res.aborted) {
          return;
        }
        if (res.statusCode === 401) {
          return;
        }
        setContracts(res.isLiveApi ? res.data : []);
        reportApiHealth(res.isLiveApi);
        setIsLoading(false);
        setIsRefreshing(false);
      } finally {
        if (activeAbortRef.current === controller) {
          setIsRefreshing(false);
        }
      }
    },
    [selectedBranchId, reportApiHealth],
  );

  useEffect(() => {
    void loadVaultItems({ silent: false });
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadVaultItems]);

  const stats = useMemo(() => {
    let sealedBranchCount = 0;
    let cavetVaultCount = 0;
    let centralOrTransitCount = 0;
    let releasedCount = 0;
    let totalInsuranceVnd = VndMoney.ZERO;

    for (const c of contracts) {
      if (c.custodyState === CollateralCustodyState.SEALED_AT_BRANCH_VAULT) {
        sealedBranchCount += 1;
      } else if (c.custodyState === CollateralCustodyState.BORROWED_BY_CUSTOMER_CAVET) {
        cavetVaultCount += 1;
      } else if (
        c.custodyState === CollateralCustodyState.STORED_AT_CENTRAL_VAULT ||
        c.custodyState === CollateralCustodyState.IN_TRANSIT_TO_CENTRAL ||
        c.custodyState === CollateralCustodyState.IN_TRANSIT_TO_BRANCH
      ) {
        centralOrTransitCount += 1;
      } else if (c.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER) {
        releasedCount += 1;
      }

      if (
        c.custodyState !== CollateralCustodyState.RELEASED_TO_CUSTOMER &&
        !isClosedContractStatus(c.status)
      ) {
        totalInsuranceVnd = totalInsuranceVnd.add(
          compute150PercentInsuranceVnd(c.originalPrincipalVnd ?? c.principalVnd),
        );
      }
    }

    return {
      sealedBranchCount,
      cavetVaultCount,
      centralOrTransitCount,
      releasedCount,
      totalInsuranceVnd,
    };
  }, [contracts]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contracts.filter((c) => {
      if (custodyFilter !== 'ALL' && c.custodyState !== custodyFilter) {
        return false;
      }
      if (
        categoryFilter !== 'ALL' &&
        normalizeAssetCategory(c.productCode) !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.sealBarcode.toLowerCase().includes(q) ||
        c.vaultBayCode.toLowerCase().includes(q) ||
        c.contractCode.toLowerCase().includes(q) ||
        c.collateralDescription.toLowerCase().includes(q) ||
        c.serialOrChassis.toLowerCase().includes(q) ||
        getAssetCategoryLabel(c.productCode).toLowerCase().includes(q) ||
        c.productCode.toLowerCase().includes(q)
      );
    });
  }, [contracts, custodyFilter, categoryFilter, searchQuery]);

  const modalCustodyOptions = useMemo(() => {
    if (!editingContract) return [];
    return getValidCustodyOptionsForContract(editingContract);
  }, [editingContract]);

  const openCustodyModal = (contract: PawnContractDetailDto) => {
    if (!isApiLive || !canMutateCustody) return;
    const validOptions = getValidCustodyOptionsForContract(contract);
    if (validOptions.length === 0) return;

    const preferredDefault =
      contract.status === ContractStatus.REDEEMED &&
      validOptions.some((o) => o.value === CollateralCustodyState.RELEASED_TO_CUSTOMER)
        ? CollateralCustodyState.RELEASED_TO_CUSTOMER
        : (validOptions.find((o) => o.value === contract.custodyState)?.value ??
          validOptions[0]!.value);

    setEditingContract(contract);
    setNextCustodyState(preferredDefault);
    setNextSealBarcode(contract.sealBarcode);
    setNextVaultBay(contract.vaultBayCode);
    setConfirmedHandover(false);
    setModalError(null);
  };

  usePosModalDismiss(editingContract !== null, isSaving, () => setEditingContract(null));

  // Validate seal/bay format client-side and omit empty strings instead of sending `""`
  const handleSaveCustody = async () => {
    if (!editingContract || !isApiLive || !canMutateCustody) return;
    if (
      nextCustodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER &&
      !confirmedHandover
    ) {
      return;
    }

    const trimmedSeal = nextSealBarcode.trim();
    const trimmedBay = nextVaultBay.trim();

    if (trimmedSeal.length > 0 && !SAFE_SEAL_BARCODE_REGEX.test(trimmedSeal)) {
      setModalError(
        'Mã tem niêm phong chỉ chấp nhận 3 – 64 ký tự chữ, số, dấu #, gạch ngang (-) và gạch dưới (_).',
      );
      return;
    }
    if (trimmedBay.length > 0 && !SAFE_VAULT_BAY_REGEX.test(trimmedBay)) {
      setModalError(
        'Mã ngăn két sắt / ô kho chỉ chấp nhận 2 – 64 ký tự chữ, số, gạch ngang (-) và gạch dưới (_).',
      );
      return;
    }

    setModalError(null);
    setIsSaving(true);
    setBanner(null);
    try {
      const payload: UpdateVaultCustodyRequestDto = {
        custodyState: nextCustodyState,
        ...(trimmedSeal.length > 0 ? { sealBarcode: trimmedSeal } : {}),
        ...(trimmedBay.length > 0 ? { vaultBayCode: trimmedBay } : {}),
      };
      const updated = await updateContractVaultCustody(editingContract.id, payload);
      setContracts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setBanner({
        tone: 'success',
        message:
          updated.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER
            ? `Đã xác nhận xuất kho & bàn giao tài sản trả khách hàng cho HĐ ${updated.contractCode}.`
            : `Đã cập nhật biên bản kiểm kê két sắt cho HĐ ${updated.contractCode} (${updated.sealBarcode} -> ${updated.vaultBayCode}).`,
      });
      setEditingContract(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Lỗi cập nhật trạng thái lưu kho: ${err.message}`
          : 'Không thể kết nối API quản lý két sắt.';
      setModalError(msg);
      setBanner({
        tone: 'error',
        message: msg,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bank-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
            Kho Két Sắt Chống Cháy &amp; Sổ Kiểm Kê Tem Vỡ Niêm Phong
          </h1>
          <p className="mt-1 text-[15px] text-[#475569]">
            Quản lý định vị ngăn két sắt, tủ chống ẩm, bãi xe PCCC, luân chuyển kho Hội Sở và biên
            bản bàn giao hoàn trả tài sản sau tất toán.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Sentence case Vietnamese */}
          {!isApiLive && (
            <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-extrabold text-[#991B1B] whitespace-nowrap">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Mất kết nối API — Đã khóa kiểm kê
            </span>
          )}
          <button
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={() => void loadVaultItems({ silent: true })}
            className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 ${
                isLoading || isRefreshing ? 'animate-spin text-[#0F3D91]' : ''
              }`}
            />
            Kiểm kê lại Két sắt
          </button>
        </div>
      </div>

      {/* Vault KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Niêm phong Két PGD</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? stats.sealedBranchCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">tài sản</span>
              </p>
            </div>
            <div className="bank-tint-sq">
              <LockKeyhole className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Nguyên tem chữ ký khách
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Lưu hồ sơ Cà vẹt</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? stats.cavetVaultCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">bộ hồ sơ</span>
              </p>
            </div>
            <div className="bank-tint-sq is-sky">
              <FileText className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Két chống cháy hồ sơ gốc
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Kho Trung tâm / Luân chuyển</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? stats.centralOrTransitCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">tài sản</span>
              </p>
            </div>
            <div className="bank-tint-sq is-gold">
              <Truck className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Niêm phong kép liên PGD
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Đã bàn giao trả khách</p>
              <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? stats.releasedCount : '—'}
                </span>
                <span className="text-[15px] font-semibold text-[#47546A]">tài sản</span>
              </p>
            </div>
            <div className="bank-tint-sq">
              <PackageCheck className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm text-[#64748B]">
            Sau tất toán chuộc đồ
          </p>
        </div>

        <div className="bank-card flex h-full flex-col justify-between p-5 sm:col-span-2 lg:col-span-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#47546A]">Hạn mức cam kết bảo quản</p>
              <p className="mt-2 whitespace-nowrap">
                <span className="bank-stat text-[28px]">
                  {isApiLive && !isLoading ? formatVnd(stats.totalInsuranceVnd) : '—'}
                </span>
              </p>
            </div>
            <div className="bank-tint-sq is-gold">
              <ShieldCheck className="h-5 w-5 shrink-0" />
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-2.5 text-sm font-bold text-emerald-700">
            Hệ thống PCCC &amp; An ninh 24/7
          </p>
        </div>
      </div>

      {/* AlertTriangle + role="alert" on error banner */}
      {banner && (
        <div
          role={banner.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold ${
            banner.tone === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-[#991B1B]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {banner.tone === 'error' ? (
              <AlertTriangle className="h-5 w-5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Vault Registry Table */}
      <section className="bank-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 sm:w-auto">
            <div className="flex items-center gap-2">
              <LockKeyhole className="h-5 w-5 shrink-0 text-[#0F3D91]" />
              <label
                htmlFor="vault-filter"
                className="text-sm font-bold text-[#0F172A] whitespace-nowrap"
              >
                Trạng thái lưu kho:
              </label>
            </div>
            <select
              id="vault-filter"
              value={custodyFilter}
              onChange={(e) => setCustodyFilter(e.target.value)}
              className="pos-input min-h-[44px] w-full max-w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white pl-3.5 pr-10 py-2 text-[15px] font-semibold text-[#0F172A] sm:w-auto"
            >
              <option value="ALL">Tất cả trạng thái ({contracts.length})</option>
              {CUSTODY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 sm:w-auto">
            <label
              htmlFor="vault-category-filter"
              className="text-sm font-bold text-[#0F172A] whitespace-nowrap"
            >
              Nhóm tài sản:
            </label>
            <select
              id="vault-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="pos-input min-h-[44px] w-full max-w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white pl-3.5 pr-10 py-2 text-[15px] font-semibold text-[#0F172A] sm:w-auto"
            >
              <option value="ALL">Tất cả nhóm ({ASSET_CATEGORY_LIST.length})</option>
              {ASSET_CATEGORY_LIST.map((cat) => (
                <option key={cat.code} value={cat.code}>
                  {cat.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              maxLength={120}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm #SEAL-446, ngăn két..."
              aria-label="Tìm kiếm mã vạch niêm phong"
              className="pos-input min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white py-2 pl-9 pr-3.5 text-[15px] text-[#0F172A]"
            />
          </div>
        </div>

        {/* Mobile, Tablet & Small-Laptop Vault Cards (<1280px) */}
        <div className="xl:hidden divide-y divide-[#E2E8F0]">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
              Đang đồng bộ danh mục tài sản trong két sắt...
            </div>
          ) : !isApiLive ? (
            <div className="px-4 py-10 text-center text-[15px] font-bold text-[#991B1B]">
              Mất kết nối tới Core API. Sổ kiểm kê két sắt tạm thời khóa cập nhật để bảo vệ an toàn
              tài sản lưu giữ.
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="px-4 py-10 text-center text-[15px] text-[#475569]">
              Không có tài sản nào khớp mã tem niêm phong hoặc bộ lọc.
            </div>
          ) : (
            filteredItems.map((item) => {
              const custodyBadge = getCustodyStateBadge(item.custodyState);
              const contractBadge = getContractStatusBadge(item.status);
              const basePrincipal = item.originalPrincipalVnd ?? item.principalVnd;
              const insurance150 = compute150PercentInsuranceVnd(basePrincipal);
              const validNext = getValidCustodyOptionsForContract(item);
              const isActionDisabled =
                !isApiLive || !canMutateCustody || validNext.length === 0;
              const needsPostRedeemHandover =
                item.status === ContractStatus.REDEEMED &&
                item.custodyState !== CollateralCustodyState.RELEASED_TO_CUSTOMER;

              return (
                <article key={item.id} className="p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-extrabold text-[#0F3D91] whitespace-nowrap">
                      <QrCode className="h-4 w-4 shrink-0 text-[#0F3D91]" />
                      {item.sealBarcode}
                    </div>
                    <PosStatusBadge badge={custodyBadge} />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 tabular-nums">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                          {getAssetCategoryLabel(item.productCode)}
                        </span>
                        <span className="text-[15px] font-bold text-[#0F172A]">
                          {item.collateralDescription}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm text-[#475569] break-all">
                        {item.serialOrChassis}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-[#334155]">
                        Vị trí: {item.vaultBayCode} • {formatShortBranchName(item.branchName)}
                      </p>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0F3D91]">
                          {item.contractCode}
                        </span>
                        <PosStatusBadge badge={contractBadge} />
                      </div>
                      <p className="mt-0.5 text-[15px] font-bold text-[#0F172A]">
                        {item.customerName}
                      </p>
                      <p className="mt-1 text-sm font-extrabold text-emerald-800">
                        Cam kết bảo quản: {formatVnd(insurance150)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isActionDisabled}
                    onClick={() => openCustodyModal(item)}
                    className={`bank-btn bank-focus min-h-[44px] w-full px-4 text-sm disabled:opacity-50 ${
                      needsPostRedeemHandover ? 'bank-btn-primary' : 'bank-btn-ghost'
                    }`}
                  >
                    <Edit3 className="h-4 w-4 shrink-0" />
                    {item.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER
                      ? 'Đã bàn giao trả khách'
                      : needsPostRedeemHandover
                        ? 'Xác nhận xuất kho trả khách'
                        : 'Kiểm kê kho & Điều chuyển két'}
                  </button>
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Vault Registry Table (>=1280px, Zero Clipping) */}
        <div className="hidden xl:block">
          <table className="w-full table-fixed border-collapse text-left text-[15px]">
            <colgroup>
              <col className="w-[184px]" />
              <col className="w-[172px]" />
              <col />
              <col className="w-[178px]" />
              <col className="w-[172px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-sm font-semibold text-[#47546A]">
                <th className="px-3 py-3">Mã tem &amp; Ngăn két</th>
                <th className="px-3 py-3">Hợp đồng &amp; Khách hàng</th>
                <th className="px-3 py-3">Tài sản &amp; Niêm phong</th>
                <th className="px-3 py-3 text-right">Hạn mức bảo quản</th>
                <th className="px-3 py-3 text-right">Kiểm kê</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                    Đang đồng bộ danh mục tài sản trong két sắt...
                  </td>
                </tr>
              ) : !isApiLive ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-[15px] font-bold text-[#991B1B]"
                  >
                    Mất kết nối tới Core API. Sổ kiểm kê két sắt tạm thời khóa cập nhật để bảo vệ an
                    toàn tài sản lưu giữ.
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-[15px] text-[#475569]">
                    Không có tài sản nào khớp mã tem niêm phong hoặc bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const custodyBadge = getCustodyStateBadge(item.custodyState);
                  const contractBadge = getContractStatusBadge(item.status);
                  const basePrincipal = item.originalPrincipalVnd ?? item.principalVnd;
                  const insurance150 = compute150PercentInsuranceVnd(basePrincipal);
                  const validNext = getValidCustodyOptionsForContract(item);
                  const isActionDisabled =
                    !isApiLive || !canMutateCustody || validNext.length === 0;
                  const needsPostRedeemHandover =
                    item.status === ContractStatus.REDEEMED &&
                    item.custodyState !== CollateralCustodyState.RELEASED_TO_CUSTOMER;

                  return (
                    <tr key={item.id} className="bank-row-hover bg-white">
                      <td className="px-3 py-3 align-top tabular-nums">
                        <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-extrabold text-[#0F3D91]">
                          <QrCode className="h-4 w-4 shrink-0 text-[#0F3D91]" />
                          <span className="truncate">{item.sealBarcode}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-bold text-[#0F172A] break-words">
                          Két: {item.vaultBayCode}
                        </p>
                        <p className="text-sm text-[#475569] break-words">
                          {formatShortBranchName(item.branchName)}
                        </p>
                      </td>

                      <td className="px-3 py-3 align-top tabular-nums">
                        <p className="text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                          {item.contractCode}
                        </p>
                        <p className="mt-0.5 text-[15px] font-bold text-[#0F172A] break-words">
                          {item.customerName}
                        </p>
                        <div className="mt-1.5">
                          <PosStatusBadge badge={contractBadge} />
                        </div>
                      </td>

                      <td className="px-3 py-3 align-top min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                            {getAssetCategoryLabel(item.productCode)}
                          </span>
                          <span className="text-[15px] font-bold text-[#0F172A] leading-snug break-words">
                            {item.collateralDescription}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#334155] tabular-nums break-words">
                          {item.serialOrChassis}
                        </p>
                        <div className="mt-1.5">
                          <PosStatusBadge badge={custodyBadge} />
                        </div>
                      </td>

                      <td className="px-3 py-3 align-top text-right tabular-nums">
                        <p className="text-base font-extrabold text-emerald-800 whitespace-nowrap">
                          {formatVnd(insurance150)}
                        </p>
                        <p className="mt-0.5 text-sm text-[#475569] whitespace-nowrap">
                          Gốc: {formatVnd(basePrincipal)}
                        </p>
                        <span className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-emerald-700 whitespace-nowrap">
                          <ShieldCheck className="h-4 w-4 shrink-0" /> 150% giá trị gốc
                        </span>
                      </td>

                      <td className="px-3 py-3 align-top text-right">
                        <button
                          type="button"
                          disabled={isActionDisabled}
                          title={
                            !isApiLive
                              ? 'Tạm khóa khi mất kết nối API'
                              : !canMutateCustody
                                ? 'Vai trò hiện tại chỉ có quyền xem sổ két sắt'
                                : validNext.length === 0
                                  ? 'Tài sản đã kết thúc quy trình lưu kho'
                                  : undefined
                          }
                          onClick={() => openCustodyModal(item)}
                          className={`bank-btn bank-focus min-h-[44px] px-3 text-sm disabled:opacity-50 whitespace-nowrap ${
                            needsPostRedeemHandover ? 'bank-btn-primary' : 'bank-btn-ghost'
                          }`}
                        >
                          <Edit3 className="h-4 w-4 shrink-0" />
                          {item.custodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER
                            ? 'Đã trả khách'
                            : needsPostRedeemHandover
                              ? 'Bàn giao khách'
                              : 'Kiểm kê kho'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custody Audit & Handover Modal */}
      {editingContract && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vault-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setEditingContract(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[20px] border border-[var(--bank-line-strong)] bg-white shadow-[var(--shadow-pop)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4 text-[#0F172A]">
              <div className="flex min-w-0 items-start gap-2.5">
                <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#0F3D91]" />
                <div className="min-w-0">
                  <h2 id="vault-modal-title" className="text-lg font-extrabold tracking-tight">
                    Biên Bản Kiểm Kê &amp; Điều Chuyển Két Sắt
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-[#BFDBFE] bg-[#EEF4FF] px-2 py-0.5 text-sm font-semibold text-[#0F3D91] whitespace-nowrap">
                      {getAssetCategoryLabel(editingContract.productCode)}
                    </span>
                    <span className="text-sm font-bold text-[#0F3D91] tabular-nums">
                      {editingContract.contractCode}
                    </span>
                    <span className="text-sm text-[#475569]">
                      — {editingContract.collateralDescription}
                    </span>
                  </div>
                </div>
              </div>
              {/* Disable X button while saving */}
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setEditingContract(null)}
                aria-label="Đóng cửa sổ"
                data-modal-autofocus
                className="pos-btn bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] disabled:opacity-50"
              >
                <X className="h-5 w-5 shrink-0" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-[15px]">
              {modalError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-[#991B1B]"
                >
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="custody-state-select"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Trạng thái lưu giữ vật lý tiếp theo *
                </label>
                <select
                  id="custody-state-select"
                  disabled={isSaving}
                  value={nextCustodyState}
                  onChange={(e) => {
                    setNextCustodyState(e.target.value as CollateralCustodyState);
                    setConfirmedHandover(false);
                  }}
                  className="pos-input min-h-[46px] w-full min-w-0 truncate rounded-xl border border-[#CBD5E1] bg-white pl-3.5 pr-10 py-2.5 text-[15px] font-semibold text-[#0F172A]"
                >
                  {modalCustodyOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {editingContract.status === ContractStatus.REDEEMED ? (
                  <p className="mt-1.5 text-sm font-semibold text-emerald-800">
                    Hợp đồng đã tất toán đủ gốc &amp; phí. Nếu tài sản đang ở Kho Trung tâm HO, vui
                    lòng điều chuyển về Két PGD trước khi bàn giao trả khách hàng.
                  </p>
                ) : (
                  <p className="mt-1.5 text-sm text-[#64748B]">
                    Hệ thống chỉ hiển thị các bước luân chuyển hợp lệ theo trạng thái hiện tại của
                    hợp đồng.
                  </p>
                )}
              </div>

              {nextCustodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm">
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 font-semibold text-amber-950">
                    <input
                      type="checkbox"
                      disabled={isSaving}
                      checked={confirmedHandover}
                      onChange={(e) => setConfirmedHandover(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-amber-400 accent-[#0F3D91]"
                    />
                    <span>
                      Tôi xác nhận đã đối chiếu CCCD bản gốc của khách hàng{' '}
                      <strong>{editingContract.customerName}</strong>, kiểm tra nguyên vẹn tem niêm
                      phong <strong>{editingContract.sealBarcode}</strong> và ký biên bản bàn giao
                      trả tài sản.
                    </span>
                  </label>
                </div>
              )}

              <div>
                <label
                  htmlFor="custody-seal"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Mã Tem Vỡ Niêm Phong (#SEAL-446-...)
                </label>
                <input
                  id="custody-seal"
                  type="text"
                  maxLength={64}
                  disabled={isSaving}
                  value={nextSealBarcode}
                  onChange={(e) => {
                    setModalError(null);
                    setNextSealBarcode(e.target.value);
                  }}
                  placeholder="Để trống nếu giữ nguyên mã tem hiện tại"
                  className="pos-input min-h-[46px] w-full rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-3.5 py-2.5 text-[15px] font-extrabold text-[#0F3D91] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="custody-bay"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Ngăn két sắt / Ô kho lưu giữ
                </label>
                <input
                  id="custody-bay"
                  type="text"
                  maxLength={64}
                  disabled={isSaving}
                  value={nextVaultBay}
                  onChange={(e) => {
                    setModalError(null);
                    setNextVaultBay(e.target.value);
                  }}
                  placeholder="Để trống nếu giữ nguyên ngăn két hiện tại"
                  className="pos-input min-h-[46px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F172A] tabular-nums"
                />
                <p className="mt-1 text-sm text-[#64748B]">
                  Quy chuẩn tiền tố ngăn két: Ô tô (KÉT-OTO), Xe máy (BÃI-PCCC), Điện thoại
                  (TỦ-ẨM-PHONE), Laptop (TỦ-ẨM-LAP), Máy ảnh (TỦ-ẨM-CAM).
                </p>
              </div>

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-end">
                {/* Disable "Đóng" button while saving */}
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setEditingContract(null)}
                  className="bank-btn bank-btn-ghost bank-focus px-5 text-sm whitespace-nowrap disabled:opacity-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={
                    isSaving ||
                    !isApiLive ||
                    !canMutateCustody ||
                    (nextCustodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER &&
                      !confirmedHandover)
                  }
                  onClick={() => void handleSaveCustody()}
                  className="bank-btn bank-btn-primary bank-focus px-5 text-sm disabled:opacity-50 whitespace-nowrap"
                >
                  {isSaving
                    ? 'Đang lưu biên bản...'
                    : nextCustodyState === CollateralCustodyState.RELEASED_TO_CUSTOMER
                      ? 'Xác nhận bàn giao trả khách'
                      : 'Lưu cập nhật két sắt'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
