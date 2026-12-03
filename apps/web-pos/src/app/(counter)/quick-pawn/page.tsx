'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AssetCategoryCode,
  BRAND_446,
  DisbursementChannel,
  normalizeAssetCategory,
  type CreatePawnContractRequestDto,
  type LeadRecordDto,
  type PawnContractDetailDto,
} from '@webcamdo/contracts';
import {
  MAX_STATUTORY_ANNUAL_INTEREST_BPS,
  VndMoney,
  calculatePeriodCharges,
  resolveProductPolicy,
} from '@webcamdo/financial-engine';
import { formatVnd, formatVndShort } from '@webcamdo/ui';
import { isClosedContractStatus } from '@webcamdo/ui/pos';
import { canRoleAccessPosPath } from '@/lib/pos-auth-cookie';
import {
  PosApiError,
  createPosPawnContract,
  fetchPosContracts,
  fetchPosLeadById,
} from '@/lib/pos-api';
import {
  ASSET_CATEGORY_LIST,
  ASSET_CATEGORY_META,
  CATEGORY_MAX_LOAN_VND,
  DISBURSEMENT_CHANNEL_LABELS,
  compute150PercentInsuranceVnd,
} from '@/lib/pos-constants';
import { PawnContractPrintSheet } from '@/components/pawn-contract-print-sheet';
import { usePosSession } from '@/components/pos-session-context';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Banknote,
  Calculator,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';

const SAFE_SEAL_BARCODE_REGEX = /^[#A-Za-z0-9_-]{3,64}$/;
const SAFE_VAULT_BAY_REGEX = /^[A-Za-z0-9_\u00C0-\u1EF9-]{2,64}$/;
const QUICK_PAWN_DRAFT_STORAGE_KEY = 'camdo446:pos:quick-pawn-draft:v1';

interface QuickPawnNonSensitiveDraft {
  readonly branchId: string;
  readonly customerName: string;
  readonly customerPhone: string;
  readonly customerAddress: string;
  readonly productCode: string;
  readonly collateralDescription: string;
  readonly serialOrChassis: string;
  readonly odoOrCondition: string;
  readonly appraisedValueRaw: string;
  readonly principalRaw: string;
  readonly termMonths: number;
  readonly disbursementChannel: DisbursementChannel;
  readonly bankAccountInfo: string;
  readonly sealBarcode: string;
  readonly vaultBayCode: string;
  readonly savedAtIso: string;
}

function formatLiveVndDigits(rawDigits: string): string {
  const clean = rawDigits.replace(/^0+(?=\d)/, '');
  if (!clean) return '';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function parseVndInputWithGuard(inputValue: string): {
  readonly digits: string | null;
  readonly warning: string | null;
} {
  if (inputValue.includes('-')) {
    return {
      digits: null,
      warning: 'Không được nhập số âm (-). Vui lòng nhập số nguyên VNĐ dương.',
    };
  }
  if (inputValue.includes(',')) {
    return {
      digits: null,
      warning: 'Không nhập phần thập phân (,). Vui lòng nhập chẵn số nguyên VNĐ.',
    };
  }
  const stripped = inputValue.replace(/[.\s]/g, '');
  if (/[^\d]/.test(stripped)) {
    return {
      digits: null,
      warning: 'Chỉ chấp nhận chữ số nguyên VNĐ dương.',
    };
  }
  return {
    digits: stripped.slice(0, 11),
    warning: null,
  };
}

function readSavedDraftFromSession(): QuickPawnNonSensitiveDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(QUICK_PAWN_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuickPawnNonSensitiveDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    const hasAnyField = Boolean(
      parsed.customerName?.trim() ||
        parsed.customerPhone?.trim() ||
        parsed.customerAddress?.trim() ||
        parsed.collateralDescription?.trim() ||
        parsed.serialOrChassis?.trim() ||
        parsed.odoOrCondition?.trim() ||
        parsed.principalRaw?.trim() ||
        parsed.appraisedValueRaw?.trim(),
    );
    if (!hasAnyField) return null;
    return {
      branchId: typeof parsed.branchId === 'string' ? parsed.branchId : '',
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
      customerPhone: typeof parsed.customerPhone === 'string' ? parsed.customerPhone : '',
      customerAddress: typeof parsed.customerAddress === 'string' ? parsed.customerAddress : '',
      productCode:
        typeof parsed.productCode === 'string' ? parsed.productCode : AssetCategoryCode.MOTORBIKE,
      collateralDescription:
        typeof parsed.collateralDescription === 'string' ? parsed.collateralDescription : '',
      serialOrChassis:
        typeof parsed.serialOrChassis === 'string' ? parsed.serialOrChassis : '',
      odoOrCondition: typeof parsed.odoOrCondition === 'string' ? parsed.odoOrCondition : '',
      appraisedValueRaw:
        typeof parsed.appraisedValueRaw === 'string' ? parsed.appraisedValueRaw : '',
      principalRaw: typeof parsed.principalRaw === 'string' ? parsed.principalRaw : '',
      termMonths:
        typeof parsed.termMonths === 'number' && [1, 3, 6].includes(parsed.termMonths)
          ? parsed.termMonths
          : 1,
      disbursementChannel:
        parsed.disbursementChannel === DisbursementChannel.BRANCH_CASH
          ? DisbursementChannel.BRANCH_CASH
          : DisbursementChannel.BANK_TRANSFER,
      bankAccountInfo: typeof parsed.bankAccountInfo === 'string' ? parsed.bankAccountInfo : '',
      sealBarcode: typeof parsed.sealBarcode === 'string' ? parsed.sealBarcode : '',
      vaultBayCode: typeof parsed.vaultBayCode === 'string' ? parsed.vaultBayCode : '',
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : '',
    };
  } catch {
    return null;
  }
}

function clearSavedDraftFromSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(QUICK_PAWN_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore sessionStorage restrictions
  }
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

function QuickPawnOriginationForm() {
  const searchParams = useSearchParams();
  const leadIdParam = searchParams.get('leadId');
  const { branches, activeCounterBranch, activeOperator, isApiLive } = usePosSession();

  const canOriginate = Boolean(
    activeOperator && canRoleAccessPosPath(activeOperator.role, '/quick-pawn'),
  );

  // Linked Lead State
  const [linkedLead, setLinkedLead] = useState<LeadRecordDto | null>(null);
  const [loadingLead, setLoadingLead] = useState<boolean>(false);
  const [branchScopeWarning, setBranchScopeWarning] = useState<string | null>(null);

  // Saved non-sensitive sessionStorage draft banner
  const [availableDraft, setAvailableDraft] = useState<QuickPawnNonSensitiveDraft | null>(null);
  const [draftRestoredNotice, setDraftRestoredNotice] = useState<boolean>(false);

  // Step 1: Customer KYC (Strictly empty defaults)
  const [branchId, setBranchId] = useState<string>(activeCounterBranch.id);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerCccd, setCustomerCccd] = useState<string>('');
  const [customerAddress, setCustomerAddress] = useState<string>('');

  // Step 2: Collateral Inspection & Seal (Blank sealBarcode & vaultBayCode so Core API assigns unique sequence)
  const [productCode, setProductCode] = useState<string>(AssetCategoryCode.MOTORBIKE);
  const [collateralDescription, setCollateralDescription] = useState<string>('');
  const [serialOrChassis, setSerialOrChassis] = useState<string>('');
  const [odoOrCondition, setOdoOrCondition] = useState<string>('');
  const [appraisedValueRaw, setAppraisedValueRaw] = useState<string>('');
  const [sealBarcode, setSealBarcode] = useState<string>('');
  const [vaultBayCode, setVaultBayCode] = useState<string>('');

  // Step 3: Loan Terms & Disbursement
  const [principalRaw, setPrincipalRaw] = useState<string>('');
  const [termMonths, setTermMonths] = useState<number>(1);
  const [disbursementChannel, setDisbursementChannel] = useState<DisbursementChannel>(
    DisbursementChannel.BANK_TRANSFER,
  );
  const [bankAccountInfo, setBankAccountInfo] = useState<string>('');
  const [vndInputWarning, setVndInputWarning] = useState<string | null>(null);

  // Explicit Counter Verification Checkboxes
  const [verifiedKycChip, setVerifiedKycChip] = useState<boolean>(false);
  const [verifiedAssetSerial, setVerifiedAssetSerial] = useState<boolean>(false);
  const [confirmedVerificationSnapshot, setConfirmedVerificationSnapshot] = useState<{
    readonly verifiedKycChip: boolean;
    readonly verifiedAssetSerial: boolean;
  }>({ verifiedKycChip: false, verifiedAssetSerial: false });

  // H1 Fix: Keep idempotencyKey across ambiguous failures (timeout/network/5xx) and lock form until reconciled!
  const idempotencyKeyRef = useRef<string | null>(null);
  const [reconciliationRequired, setReconciliationRequired] = useState<boolean>(false);
  const [isReconciling, setIsReconciling] = useState<boolean>(false);

  const rotateIdempotencyKeyOnConfirmedEdit = useCallback(() => {
    if (!reconciliationRequired) {
      idempotencyKeyRef.current = null;
    }
  }, [reconciliationRequired]);

  // Submission & Result State
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdContract, setCreatedContract] = useState<PawnContractDetailDto | null>(null);
  const submitErrorRef = useRef<HTMLDivElement | null>(null);

  // Guarantee controlled `branchId` <select> value is ALWAYS in `branches`
  const resolvedBranchId = useMemo(() => {
    if (branches.some((b) => b.id === branchId)) {
      return branchId;
    }
    return branches[0]?.id ?? activeCounterBranch.id;
  }, [branches, branchId, activeCounterBranch.id]);

  useEffect(() => {
    if (branches.length > 0 && !branches.some((b) => b.id === branchId)) {
      const fallback = branches[0]!;
      setBranchId(fallback.id);
      setBranchScopeWarning(
        `Phiếu thẩm định thuộc Phòng Giao Dịch nằm ngoài phạm vi phân quyền của tài khoản — hệ thống đã chuyển về ${fallback.name}.`,
      );
    }
  }, [branches, branchId]);

  useEffect(() => {
    if (!linkedLead && branches.some((b) => b.id === activeCounterBranch.id)) {
      setBranchId(activeCounterBranch.id);
    }
  }, [activeCounterBranch.id, linkedLead, branches]);

  // Offer saved non-sensitive draft on mount when not loading a fresh online lead
  useEffect(() => {
    if (leadIdParam) return;
    const saved = readSavedDraftFromSession();
    if (saved) {
      setAvailableDraft(saved);
    }
  }, [leadIdParam]);

  // Only prefill genuine lead contact/model/requested amount and validate branch scope
  useEffect(() => {
    if (!leadIdParam) return;
    let active = true;
    setLoadingLead(true);
    void fetchPosLeadById(leadIdParam).then((lead) => {
      if (!active) return;
      setLoadingLead(false);
      if (!lead) return;
      idempotencyKeyRef.current = null;
      setReconciliationRequired(false);
      setLinkedLead(lead);

      if (branches.length > 0 && !branches.some((b) => b.id === lead.branchId)) {
        const fallback = branches[0]!;
        setBranchId(fallback.id);
        setBranchScopeWarning(
          `Phiếu ${lead.ticketCode} thuộc ${lead.branchName} nằm ngoài phạm vi phân quyền — hệ thống đã gán về ${fallback.name}.`,
        );
      } else {
        setBranchScopeWarning(null);
        setBranchId(lead.branchId);
      }

      setCustomerName(lead.customerName.slice(0, 120));
      setCustomerPhone(lead.phone.replace(/\D/g, '').slice(0, 10));
      const normalizedCat = normalizeAssetCategory(lead.assetCategory);
      setProductCode(normalizedCat);
      setCollateralDescription(lead.modelName.slice(0, 250));
      setPrincipalRaw(lead.estimatedLoanVnd.replace(/\D/g, ''));
      setAppraisedValueRaw('');
      setSerialOrChassis('');
      setOdoOrCondition('');
      setSealBarcode('');
      setVaultBayCode('');
    });
    return () => {
      active = false;
    };
  }, [leadIdParam, branches]);

  const isFormDirty = useMemo(() => {
    if (createdContract) return false;
    return Boolean(
      customerName.trim() ||
        customerPhone.trim() ||
        customerCccd.trim() ||
        customerAddress.trim() ||
        collateralDescription.trim() ||
        serialOrChassis.trim() ||
        odoOrCondition.trim() ||
        principalRaw.trim() ||
        appraisedValueRaw.trim() ||
        bankAccountInfo.trim() ||
        sealBarcode.trim() ||
        vaultBayCode.trim(),
    );
  }, [
    createdContract,
    customerName,
    customerPhone,
    customerCccd,
    customerAddress,
    collateralDescription,
    serialOrChassis,
    odoOrCondition,
    principalRaw,
    appraisedValueRaw,
    bankAccountInfo,
    sealBarcode,
    vaultBayCode,
  ]);

  // Persist non-sensitive draft fields (EXCLUDING customerCccd!) to sessionStorage
  useEffect(() => {
    if (createdContract || !isFormDirty) return;
    try {
      const draft: QuickPawnNonSensitiveDraft = {
        branchId: resolvedBranchId,
        customerName,
        customerPhone,
        customerAddress,
        productCode,
        collateralDescription,
        serialOrChassis,
        odoOrCondition,
        appraisedValueRaw,
        principalRaw,
        termMonths,
        disbursementChannel,
        bankAccountInfo,
        sealBarcode,
        vaultBayCode,
        savedAtIso: new Date().toISOString(),
      };
      window.sessionStorage.setItem(QUICK_PAWN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    createdContract,
    isFormDirty,
    resolvedBranchId,
    customerName,
    customerPhone,
    customerAddress,
    productCode,
    collateralDescription,
    serialOrChassis,
    odoOrCondition,
    appraisedValueRaw,
    principalRaw,
    termMonths,
    disbursementChannel,
    bankAccountInfo,
    sealBarcode,
    vaultBayCode,
  ]);

  const handleRestoreDraft = () => {
    if (!availableDraft) return;
    idempotencyKeyRef.current = null;
    setReconciliationRequired(false);
    if (branches.some((b) => b.id === availableDraft.branchId)) {
      setBranchId(availableDraft.branchId);
    }
    setCustomerName(availableDraft.customerName);
    setCustomerPhone(availableDraft.customerPhone);
    setCustomerAddress(availableDraft.customerAddress);
    setProductCode(availableDraft.productCode);
    setCollateralDescription(availableDraft.collateralDescription);
    setSerialOrChassis(availableDraft.serialOrChassis);
    setOdoOrCondition(availableDraft.odoOrCondition);
    setAppraisedValueRaw(availableDraft.appraisedValueRaw);
    setPrincipalRaw(availableDraft.principalRaw);
    setTermMonths(availableDraft.termMonths);
    setDisbursementChannel(availableDraft.disbursementChannel);
    setBankAccountInfo(availableDraft.bankAccountInfo);
    setSealBarcode(availableDraft.sealBarcode);
    setVaultBayCode(availableDraft.vaultBayCode);
    setAvailableDraft(null);
    setDraftRestoredNotice(true);
  };

  const handleDiscardDraft = () => {
    clearSavedDraftFromSession();
    setAvailableDraft(null);
    setDraftRestoredNotice(false);
  };

  // Warn operator before accidentally closing/refreshing dirty origination form
  useEffect(() => {
    if (!isFormDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isFormDirty]);

  const categoryMeta =
    ASSET_CATEGORY_META[productCode] ?? ASSET_CATEGORY_META[AssetCategoryCode.MOTORBIKE];

  const handleCategoryChange = (nextCode: string) => {
    if (reconciliationRequired) return;
    rotateIdempotencyKeyOnConfirmedEdit();
    setProductCode(nextCode);
  };

  usePosModalDismiss(confirmOpen, isSubmitting, () => setConfirmOpen(false));

  useEffect(() => {
    if ((submitError || reconciliationRequired) && submitErrorRef.current) {
      submitErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [submitError, reconciliationRequired]);

  const pricingPreview = useMemo(() => {
    let policy;
    try {
      policy = resolveProductPolicy(productCode);
    } catch {
      policy = resolveProductPolicy(AssetCategoryCode.MOTORBIKE);
    }
    const digitsOnly = principalRaw.replace(/\D/g, '') || '0';
    const appraisedDigits = appraisedValueRaw.replace(/\D/g, '') || '0';
    let principalMoney = VndMoney.ZERO;
    let appraisedMoney = VndMoney.ZERO;
    try {
      principalMoney = VndMoney.of(digitsOnly);
    } catch {
      principalMoney = VndMoney.ZERO;
    }
    try {
      appraisedMoney = VndMoney.of(appraisedDigits);
    } catch {
      appraisedMoney = VndMoney.ZERO;
    }

    const cycleCharges = calculatePeriodCharges(principalMoney, policy.cycleDays, policy);
    const minEarlyCharges = calculatePeriodCharges(
      principalMoney,
      policy.minimumChargeDays,
      policy,
    );
    const insurance150 = compute150PercentInsuranceVnd(principalMoney.toString());

    const isCapCompliant =
      BigInt(policy.annualStatutoryInterestBps) <= MAX_STATUTORY_ANNUAL_INTEREST_BPS;
    const hasBothAmounts = !principalMoney.isZero() && !appraisedMoney.isZero();
    const isLtvExceeded =
      hasBothAmounts &&
      principalMoney.toBigInt() * 100n > appraisedMoney.toBigInt() * 85n;
    const categoryMax = CATEGORY_MAX_LOAN_VND[productCode] ?? 100_000_000n;
    const isCategoryCapExceeded =
      !principalMoney.isZero() && principalMoney.toBigInt() > categoryMax;

    return {
      policy,
      principalMoney,
      appraisedMoney,
      cycleCharges,
      minEarlyCharges,
      insurance150,
      isCapCompliant,
      isLtvExceeded,
      categoryMax,
      isCategoryCapExceeded,
      annualRatePct: (policy.annualStatutoryInterestBps / 100).toFixed(2),
      appraisalPct: (policy.monthlyAppraisalFeeBps / 100).toFixed(2),
      storagePct: (policy.monthlyStorageFeeBps / 100).toFixed(2),
    };
  }, [productCode, principalRaw, appraisedValueRaw]);

  const buildCurrentContractPayload = (idempotencyKey: string): CreatePawnContractRequestDto => {
    const cleanSeal = sealBarcode.trim();
    const cleanBay = vaultBayCode.trim();
    return {
      idempotencyKey,
      ...(linkedLead ? { sourceLeadId: linkedLead.id } : {}),
      branchId: resolvedBranchId,
      customerName: customerName.trim(),
      customerPhone: customerPhone.replace(/\D/g, ''),
      customerCccd: customerCccd.replace(/\D/g, ''),
      customerAddress: customerAddress.trim(),
      productCode,
      principalVnd: principalRaw.replace(/\D/g, ''),
      termMonths,
      disbursementChannel,
      ...(disbursementChannel === DisbursementChannel.BANK_TRANSFER && bankAccountInfo.trim()
        ? { bankAccountInfo: bankAccountInfo.trim() }
        : {}),
      collateralDescription: collateralDescription.trim(),
      serialOrChassis: serialOrChassis.trim(),
      odoOrCondition: odoOrCondition.trim(),
      appraisedValueVnd: appraisedValueRaw.replace(/\D/g, ''),
      ...(cleanSeal.length > 0 ? { sealBarcode: cleanSeal } : {}),
      ...(cleanBay.length > 0 ? { vaultBayCode: cleanBay } : {}),
    };
  };

  /**
   * H1 Reconciliation Helper:
   * Queries `GET /pos/contracts` checking matching `serialOrChassis` / `customerPhone`
   * to verify whether the ambiguous request already committed a contract on the server.
   */
  const findAlreadyCommittedContract = async (): Promise<{
    readonly liveChecked: boolean;
    readonly matched: PawnContractDetailDto | null;
  }> => {
    const cleanSerialLower = serialOrChassis.trim().toLowerCase();
    const cleanPhone = customerPhone.replace(/\D/g, '');
    const cleanPrincipal = principalRaw.replace(/\D/g, '');

    const [bySerialRes, byPhoneRes] = await Promise.all([
      fetchPosContracts({ branchId: resolvedBranchId, q: serialOrChassis.trim() }),
      fetchPosContracts({ branchId: resolvedBranchId, q: cleanPhone }),
    ]);

    if (!bySerialRes.isLiveApi && !byPhoneRes.isLiveApi) {
      return { liveChecked: false, matched: null };
    }

    const candidates = [...bySerialRes.data, ...byPhoneRes.data];
    const seen = new Set<string>();
    const recentCutoffMs = Date.now() - 30 * 60_000;

    for (const c of candidates) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      if (isClosedContractStatus(c.status)) continue;

      const exactSerialMatch =
        cleanSerialLower.length >= 3 &&
        c.serialOrChassis.trim().toLowerCase() === cleanSerialLower &&
        c.customerPhone.replace(/\D/g, '') === cleanPhone;

      const createdMs = Date.parse(c.createdAtIso);
      const isRecentPhonePrincipalMatch =
        Number.isFinite(createdMs) &&
        createdMs >= recentCutoffMs &&
        c.customerPhone.replace(/\D/g, '') === cleanPhone &&
        (c.originalPrincipalVnd ?? c.principalVnd) === cleanPrincipal &&
        c.collateralDescription.trim().toLowerCase() ===
          collateralDescription.trim().toLowerCase();

      if (exactSerialMatch || isRecentPhonePrincipalMatch) {
        return { liveChecked: true, matched: c };
      }
    }

    return {
      liveChecked: bySerialRes.isLiveApi && byPhoneRes.isLiveApi,
      matched: null,
    };
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setVndInputWarning(null);

    if (reconciliationRequired) {
      return;
    }

    if (!canOriginate) {
      setSubmitError('Vai trò tài khoản hiện tại không có thẩm quyền lập hợp đồng cầm cố.');
      return;
    }
    if (!isApiLive) {
      setSubmitError('Đang mất kết nối Core API. Vui lòng chờ trạng thái Trực tuyến trước khi lập hợp đồng.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.replace(/\D/g, '');
    const cleanCccd = customerCccd.replace(/\D/g, '');
    const cleanAddress = customerAddress.trim();
    const cleanCollateral = collateralDescription.trim();
    const cleanSerial = serialOrChassis.trim();
    const cleanOdo = odoOrCondition.trim();
    const cleanSeal = sealBarcode.trim();
    const cleanBay = vaultBayCode.trim();
    const normalizedDigits = principalRaw.replace(/\D/g, '');
    const appraisedDigits = appraisedValueRaw.replace(/\D/g, '');

    if (cleanName.length < 2 || cleanName.length > 120) {
      setSubmitError('Vui lòng nhập họ và tên khách hàng theo thẻ CCCD gắn chip (2 – 120 ký tự).');
      return;
    }
    if (!/^0[35789]\d{8}$/.test(cleanPhone)) {
      setSubmitError(
        'Số điện thoại khách hàng phải gồm đúng 10 chữ số di động Việt Nam (đầu 03, 05, 07, 08, 09).',
      );
      return;
    }
    if (!/^\d{12}$/.test(cleanCccd)) {
      setSubmitError('Vui lòng nhập đủ 12 chữ số trên thẻ CCCD gắn chip của khách hàng.');
      return;
    }
    if (cleanAddress.length < 5 || cleanAddress.length > 250) {
      setSubmitError('Vui lòng nhập đầy đủ địa chỉ thường trú / nơi cư trú (5 – 250 ký tự).');
      return;
    }
    if (cleanCollateral.length < 3 || cleanSerial.length < 3 || cleanOdo.length < 3) {
      setSubmitError(
        'Vui lòng điền đầy đủ Tên tài sản, Số khung/Serial/IMEI và Tình trạng/ODO kiểm định thực tế.',
      );
      return;
    }
    if (cleanSeal.length > 0 && !SAFE_SEAL_BARCODE_REGEX.test(cleanSeal)) {
      setSubmitError(
        'Mã tem niêm phong chỉ chấp nhận chữ cái, chữ số, dấu #, gạch ngang (-) và gạch dưới (_).',
      );
      return;
    }
    if (cleanBay.length > 0 && !SAFE_VAULT_BAY_REGEX.test(cleanBay)) {
      setSubmitError('Mã ngăn két sắt / ô kho chứa ký tự không hợp lệ.');
      return;
    }
    if (!appraisedDigits || BigInt(appraisedDigits) < 1_000_000n) {
      setSubmitError(
        'Vui lòng nhập Giá trị thẩm định thực tế của tài sản (tối thiểu từ 1.000.000\u00A0đ).',
      );
      return;
    }
    if (!normalizedDigits || BigInt(normalizedDigits) < 1_000_000n) {
      setSubmitError('Số tiền giải ngân tối thiểu từ 1.000.000\u00A0đ trở lên.');
      return;
    }
    if (BigInt(normalizedDigits) * 100n > BigInt(appraisedDigits) * 85n) {
      setSubmitError(
        'Số tiền giải ngân vượt trần LTV 85% giá trị thẩm định tài sản. Vui lòng điều chỉnh lại.',
      );
      return;
    }
    const categoryMax = CATEGORY_MAX_LOAN_VND[productCode] ?? 100_000_000n;
    if (BigInt(normalizedDigits) > categoryMax) {
      setSubmitError(
        `Số tiền giải ngân vượt quá hạn mức tối đa của danh mục ${categoryMeta.shortLabel} (${formatVnd(categoryMax.toString())}). Vui lòng điều chỉnh lại.`,
      );
      return;
    }
    if (
      disbursementChannel === DisbursementChannel.BANK_TRANSFER &&
      (bankAccountInfo.trim().length < 6 || bankAccountInfo.trim().length > 180)
    ) {
      setSubmitError(
        'Vui lòng nhập Ngân hàng & Số tài khoản thụ hưởng chính chủ của khách hàng trước khi chuyển khoản.',
      );
      return;
    }
    if (!verifiedKycChip || !verifiedAssetSerial) {
      setSubmitError(
        'Vui lòng tích chọn đủ 2 ô xác nhận đã đối chiếu CCCD gắn chip bản gốc và kiểm định Serial/ODO thực tế.',
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `IDEMP-446-${crypto.randomUUID()}`;
    }

    setConfirmOpen(true);
  };

  const finalizeCreatedContract = (created: PawnContractDetailDto) => {
    clearSavedDraftFromSession();
    setAvailableDraft(null);
    setDraftRestoredNotice(false);
    setReconciliationRequired(false);
    setSubmitError(null);
    setConfirmedVerificationSnapshot({
      verifiedKycChip,
      verifiedAssetSerial,
    });
    setConfirmOpen(false);
    setCreatedContract(created);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const executeDisbursement = async () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `IDEMP-446-${crypto.randomUUID()}`;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const payload = buildCurrentContractPayload(idempotencyKeyRef.current);
      const created = await createPosPawnContract(payload);
      finalizeCreatedContract(created);
    } catch (err) {
      setConfirmOpen(false);
      if (
        err instanceof PosApiError &&
        (err.statusCode === 400 || err.statusCode === 422)
      ) {
        // Definitive validation error — nothing committed on server; safe to rotate key
        idempotencyKeyRef.current = null;
        setReconciliationRequired(false);
        setSubmitError(err.message);
      } else if (
        !(err instanceof PosApiError) ||
        err.isAmbiguousFailure
      ) {
        // H1 Fix: Ambiguous failure (timeout, network error, 5xx) — KEEP idempotencyKey & lock form until reconciled!
        setReconciliationRequired(true);
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Yêu cầu trước bị gián đoạn kết nối — vui lòng đối chiếu trùng lặp trước khi phát hành.',
        );
      } else {
        setSubmitError(err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSafeReconcileAndRetry = async () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `IDEMP-446-${crypto.randomUUID()}`;
    }
    setIsReconciling(true);
    setSubmitError(null);
    try {
      const { liveChecked, matched } = await findAlreadyCommittedContract();
      if (matched) {
        finalizeCreatedContract(matched);
        return;
      }
      if (!liveChecked) {
        setSubmitError(
          'Chưa thể kết nối tới Core API để đối chiếu danh sách hợp đồng. Vui lòng thử lại khi mạng ổn định.',
        );
        return;
      }
      // Confirmed no contract exists yet -> safe retry with the EXACT SAME idempotencyKey
      const created = await createPosPawnContract(
        buildCurrentContractPayload(idempotencyKeyRef.current),
      );
      finalizeCreatedContract(created);
    } catch (err) {
      if (
        err instanceof PosApiError &&
        (err.statusCode === 400 || err.statusCode === 422)
      ) {
        idempotencyKeyRef.current = null;
        setReconciliationRequired(false);
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Không thể hoàn tất đối chiếu & gửi lại. Vui lòng thử lại.',
      );
    } finally {
      setIsReconciling(false);
    }
  };

  const handleUnlockAfterConfirmingNoDuplicate = async () => {
    setIsReconciling(true);
    setSubmitError(null);
    try {
      const { liveChecked, matched } = await findAlreadyCommittedContract();
      if (matched) {
        finalizeCreatedContract(matched);
        return;
      }
      if (!liveChecked) {
        setSubmitError(
          'Cần kết nối trực tuyến tới Core API để xác nhận chưa phát sinh hợp đồng trước khi mở khóa chỉnh sửa.',
        );
        return;
      }
      // Confirmed no contract was created on server -> unlock fields & rotate key on next edit
      idempotencyKeyRef.current = null;
      setReconciliationRequired(false);
      setSubmitError(null);
    } finally {
      setIsReconciling(false);
    }
  };

  const resetForNextContract = () => {
    idempotencyKeyRef.current = null;
    setReconciliationRequired(false);
    clearSavedDraftFromSession();
    setAvailableDraft(null);
    setDraftRestoredNotice(false);
    setBranchScopeWarning(null);
    setVndInputWarning(null);
    setSubmitError(null);
    setCreatedContract(null);
    setLinkedLead(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerCccd('');
    setCustomerAddress('');
    setCollateralDescription('');
    setSerialOrChassis('');
    setOdoOrCondition('');
    setPrincipalRaw('');
    setAppraisedValueRaw('');
    setBankAccountInfo('');
    setSealBarcode('');
    setVaultBayCode('');
    setVerifiedKycChip(false);
    setVerifiedAssetSerial(false);
    setConfirmedVerificationSnapshot({
      verifiedKycChip: false,
      verifiedAssetSerial: false,
    });
  };

  if (!canOriginate) {
    return (
      <div className="bank-card mx-auto max-w-xl p-6 text-[#0F172A] space-y-3">
        <div className="flex items-center gap-2.5 text-[#991B1B]">
          <AlertCircle className="h-6 w-6 shrink-0" />
          <h1 className="text-lg font-extrabold">
            Không đủ thẩm quyền lập hợp đồng cầm cố tại quầy
          </h1>
        </div>
        <p className="text-sm text-[#475569]">
          Chức năng phát hành hợp đồng &amp; giải ngân chỉ dành cho Giao dịch viên, Thẩm định viên
          và Cửa hàng trưởng.
        </p>
        <Link href="/" className="bank-btn bank-btn-primary bank-focus text-sm">
          Quay về Tổng quan PGD
        </Link>
      </div>
    );
  }

  if (createdContract && activeOperator) {
    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" />
            <div className="min-w-0">
              <p className="text-base font-extrabold text-emerald-950">
                Giải ngân &amp; Mở Hợp Đồng Thành Công: {createdContract.contractCode}
              </p>
              <p className="text-sm text-emerald-800">
                Tem niêm phong{' '}
                <strong className="whitespace-nowrap">{createdContract.sealBarcode}</strong> đã gán
                vào ngăn két{' '}
                <strong className="whitespace-nowrap">{createdContract.vaultBayCode}</strong> • Đã
                hạch toán Sổ Cái Kép &amp; Sổ ANTT ĐK13.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/contracts"
              className="bank-btn bank-btn-ghost bank-focus px-3.5 text-sm whitespace-nowrap"
            >
              Xem Danh Sách HĐ
            </Link>
            {canRoleAccessPosPath(activeOperator.role, '/accounting') && (
              <Link
                href="/accounting"
                className="bank-btn bank-btn-ghost bank-focus px-3.5 text-sm whitespace-nowrap"
              >
                Kiểm tra Sổ Cái
              </Link>
            )}
            <button
              type="button"
              onClick={resetForNextContract}
              className="bank-btn bank-btn-primary bank-focus px-4 text-sm whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              Lập Hợp Đồng Mới
            </button>
          </div>
        </div>

        <PawnContractPrintSheet
          contract={createdContract}
          operatorName={`${activeOperator.fullName} (${activeOperator.staffCode})`}
          verifiedKycChip={confirmedVerificationSnapshot.verifiedKycChip}
          verifiedAssetSerial={confirmedVerificationSnapshot.verifiedAssetSerial}
        />
      </div>
    );
  }

  const formFieldsLocked = reconciliationRequired || isSubmitting || isReconciling;

  return (
    <div className="space-y-5">
      {/* Top Workstation Header */}
      <div className="bank-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex min-w-0 items-start sm:items-center gap-3.5">
          <Link
            href="/"
            aria-label="Quay lại Hàng đợi Quầy"
            className="bank-btn bank-btn-ghost bank-focus h-11 w-11 shrink-0 px-0"
            title="Quay lại Hàng đợi Quầy"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
                Lập Hợp Đồng Cầm Cố Tại Quầy (&lt; 10 Phút SLA)
              </h1>
              <span className="rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-bold text-[#0F3D91] whitespace-nowrap">
                Mẫu 446/HĐCC
              </span>
            </div>
            <p className="mt-1 text-[15px] text-[#475569]">
              Luồng kiểm soát chặt chẽ: Đối chiếu CCCD gắn chip bản gốc &rarr; Kiểm định thực tế
              Serial/ODO &amp; cấp tem QR tuần tự &rarr; Giải ngân &amp; khóa biểu phí.
            </p>
          </div>
        </div>
      </div>

      {/* Saved Session Draft Recovery Banner */}
      {availableDraft && !linkedLead && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-5 py-3.5 text-sm"
        >
          <div className="flex min-w-0 items-center gap-2.5 text-[#0F3D91]">
            <RotateCcw className="h-5 w-5 shrink-0" />
            <span>
              Tìm thấy bản nháp chưa hoàn tất trong ca trực
              {availableDraft.customerName ? ` (${availableDraft.customerName})` : ''} — dữ liệu nhạy
              cảm CCCD không lưu nháp để bảo mật.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="bank-btn bank-btn-primary bank-focus px-3.5 text-sm"
            >
              Khôi phục bản nháp
            </button>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="bank-btn bank-btn-ghost bank-focus px-3.5 text-sm"
            >
              Xóa nháp
            </button>
          </div>
        </div>
      )}

      {draftRestoredNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            <span>
              Đã khôi phục thông tin nháp. Vui lòng nhập lại số CCCD gắn chip 12 số và kiểm tra kỹ
              trước khi phát hành.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDraftRestoredNotice(false)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 text-sm underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Out-of-Scope Lead Branch Warning */}
      {branchScopeWarning && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#B45309]" />
            <span>{branchScopeWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setBranchScopeWarning(null)}
            className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 text-sm underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Linked Lead Pre-fill Banner */}
      {loadingLead && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-4 py-3 text-sm font-bold text-[#0F3D91]">
          Đang đồng bộ thông tin khách hàng từ Phiếu Online ({leadIdParam})...
        </div>
      )}

      {linkedLead && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF] px-5 py-3.5 text-sm">
          <div className="flex min-w-0 items-center gap-2.5 text-[#0F3D91]">
            <BadgeCheck className="h-5 w-5 shrink-0" />
            <span>
              Đang kế thừa yêu cầu từ Phiếu Online{' '}
              <strong className="tabular-nums whitespace-nowrap">{linkedLead.ticketCode}</strong> —
              Khách hàng <strong>{linkedLead.customerName}</strong> • Vui lòng nhập thực tế số CCCD,
              Serial/Số khung và Giá trị thẩm định sau khi kiểm tra tài sản.
            </span>
          </div>
          <span className="text-base font-extrabold text-[#991B1B] tabular-nums whitespace-nowrap">
            Khách đề xuất: {formatVnd(linkedLead.estimatedLoanVnd)}
          </span>
        </div>
      )}

      {/* H1: Ambiguous Network/Timeout/5xx Reconciliation Lock Banner */}
      {reconciliationRequired && (
        <div
          ref={submitErrorRef}
          role="alert"
          className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 text-[#0F172A] space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 shrink-0 text-[#B45309] mt-0.5" />
            <div className="min-w-0 space-y-1">
              <p className="text-base font-extrabold text-amber-950">
                Yêu cầu trước bị gián đoạn kết nối — nhấn &ldquo;Kiểm tra &amp; Gửi lại an
                toàn&rdquo; để đối chiếu trùng lặp trước khi phát hành
              </p>
              <p className="text-sm text-amber-900 leading-relaxed">
                Biểu mẫu đang được khóa tạm thời để giữ nguyên khóa chống trùng lặp (
                <code className="font-bold">{idempotencyKeyRef.current}</code>) và ngăn giải ngân
                hai lần cho cùng khách hàng.
              </p>
              {submitError && (
                <p className="text-sm font-bold text-[#991B1B]">Chi tiết: {submitError}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isReconciling || !isApiLive}
              onClick={() => void handleSafeReconcileAndRetry()}
              className="bank-btn bank-btn-primary bank-focus px-4 text-sm disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${isReconciling ? 'animate-spin' : ''}`}
              />
              <span>
                {isReconciling ? 'Đang đối chiếu danh sách HĐ...' : 'Kiểm tra & Gửi lại an toàn'}
              </span>
            </button>
            <button
              type="button"
              disabled={isReconciling || !isApiLive}
              onClick={() => void handleUnlockAfterConfirmingNoDuplicate()}
              className="bank-btn bank-btn-ghost bank-focus px-4 text-sm disabled:opacity-50"
            >
              <Unlock className="h-4 w-4 shrink-0" />
              <span>Xác nhận chưa tạo HĐ &amp; Mở khóa sửa</span>
            </button>
          </div>
        </div>
      )}

      {submitError && !reconciliationRequired && (
        <div
          ref={submitErrorRef}
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3.5 text-sm font-bold text-[#991B1B]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Main Split Workstation: Left 8-col Form | Right 4-col Real-time Policy Snapshot */}
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="grid grid-cols-1 gap-5 xl:grid-cols-12"
      >
        <fieldset
          disabled={formFieldsLocked}
          className="space-y-5 xl:col-span-8 min-w-0 border-0 p-0 m-0 disabled:opacity-75"
        >
          {/* STEP 1: CUSTOMER KYC */}
          <section className="bank-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F1F5F9] pb-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F3D91] text-sm font-extrabold text-white">
                  1
                </span>
                <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                  Định Danh Khách Hàng (CCCD Gắn Chip — ĐK13)
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-800 whitespace-nowrap">
                <UserCheck className="h-4 w-4 shrink-0" />
                Đối chiếu bản gốc
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-branch"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Phòng Giao Dịch phát hành&nbsp;*
                </label>
                <select
                  id="qp-branch"
                  value={resolvedBranchId}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setBranchScopeWarning(null);
                    setBranchId(e.target.value);
                  }}
                  required
                  className="pos-input min-h-[46px] w-full min-w-0 truncate rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-3.5 pr-10 py-2.5 text-[15px] font-semibold text-[#0F172A]"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-customer-name"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Họ và tên khách hàng (Theo CCCD)&nbsp;*
                </label>
                <input
                  id="qp-customer-name"
                  type="text"
                  required
                  maxLength={120}
                  autoComplete="off"
                  value={customerName}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setCustomerName(e.target.value);
                  }}
                  placeholder="Nhập họ và tên in trên CCCD"
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#0F172A]"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-phone"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Số điện thoại di động (10 chữ số)&nbsp;*
                </label>
                <input
                  id="qp-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  autoComplete="off"
                  data-numeric="true"
                  maxLength={10}
                  value={customerPhone}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                  }}
                  placeholder="VD: 09xx xxx xxx"
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F172A] tabular-nums"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-cccd"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Số CCCD gắn chip (12 số)&nbsp;*
                </label>
                <input
                  id="qp-cccd"
                  type="text"
                  inputMode="numeric"
                  required
                  autoComplete="off"
                  data-numeric="true"
                  maxLength={12}
                  value={customerCccd}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setCustomerCccd(e.target.value.replace(/\D/g, '').slice(0, 12));
                  }}
                  placeholder="Nhập đủ 12 chữ số trên CCCD"
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F172A] tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 min-w-0">
                <label
                  htmlFor="qp-address"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Địa chỉ thường trú / Nơi cư trú hiện tại (Ghi sổ ANTT ĐK13) *
                </label>
                <input
                  id="qp-address"
                  type="text"
                  required
                  maxLength={250}
                  autoComplete="off"
                  value={customerAddress}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setCustomerAddress(e.target.value);
                  }}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố..."
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                />
              </div>
            </div>
          </section>

          {/* STEP 2: COLLATERAL APPRAISAL & TAMPER SEAL */}
          <section className="bank-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F1F5F9] pb-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F3D91] text-sm font-extrabold text-white">
                  2
                </span>
                <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                  Thẩm Định Tài Sản &amp; Niêm Phong Két Sắt
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EEF4FF] px-2.5 py-1 text-sm font-extrabold text-[#0F3D91] tabular-nums whitespace-nowrap">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                {sealBarcode.trim() || 'Cấp tuần tự #SEAL-446'}
              </span>
            </div>

            {/* Category Selector Cards */}
            <div className="mb-4">
              <span className="mb-2 block text-sm font-bold text-[#0F172A]">
                Chọn nhóm tài sản &amp; gói chính sách lãi/phí *
              </span>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-5">
                {ASSET_CATEGORY_LIST.map((cat) => {
                  const selected = productCode === cat.code;
                  return (
                    <button
                      key={cat.code}
                      type="button"
                      disabled={formFieldsLocked}
                      title={`${cat.label} — Phân khu két mặc định: ${cat.defaultVaultBayPrefix}`}
                      onClick={() => handleCategoryChange(cat.code)}
                      className={`pos-btn bank-focus flex min-h-[76px] flex-col justify-between rounded-xl border px-3 py-2.5 text-left ${
                        selected
                          ? 'border-[#0F3D91] bg-[#EEF4FF] text-[#0F3D91] ring-1 ring-[#0F3D91]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#CBD5E1] hover:bg-white'
                      }`}
                    >
                      <p className="text-[15px] font-bold">{cat.shortLabel}</p>
                      <p className="mt-1 text-sm text-[#475569] leading-snug break-words">
                        {cat.defaultVaultBayPrefix}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-collateral-desc"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Tên tài sản / Dòng xe / Thiết bị&nbsp;*
                </label>
                <input
                  id="qp-collateral-desc"
                  type="text"
                  required
                  maxLength={250}
                  value={collateralDescription}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setCollateralDescription(e.target.value);
                  }}
                  placeholder={`VD: ${categoryMeta.sampleModel}`}
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#0F172A]"
                />
              </div>

              <div className="flex min-w-0 flex-col justify-between">
                <label
                  htmlFor="qp-serial"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  {categoryMeta.serialLabel}&nbsp;*
                </label>
                <input
                  id="qp-serial"
                  type="text"
                  required
                  maxLength={120}
                  value={serialOrChassis}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setSerialOrChassis(e.target.value);
                  }}
                  placeholder="Nhập đúng số khung / biển số / IMEI / Serial thực tế"
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#0F172A] tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 min-w-0">
                <label
                  htmlFor="qp-condition"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  {categoryMeta.odoLabel}&nbsp;*
                </label>
                <input
                  id="qp-condition"
                  type="text"
                  required
                  maxLength={200}
                  value={odoOrCondition}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setOdoOrCondition(e.target.value);
                  }}
                  placeholder="Ghi rõ số ODO thực tế, tình trạng ngoại hình, phụ kiện & thoát iCloud/MDM..."
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                />
              </div>

              {/* 15px font size & maxLength={64} */}
              <div className="min-w-0">
                <label
                  htmlFor="qp-seal"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Mã Tem Vỡ Niêm Phong QR (Tùy chọn)
                </label>
                <input
                  id="qp-seal"
                  type="text"
                  maxLength={64}
                  value={sealBarcode}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setSealBarcode(e.target.value);
                  }}
                  placeholder="Để trống để hệ thống tự cấp #SEAL-446-XXXX duy nhất"
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#BFDBFE] bg-[#EEF4FF]/60 px-3.5 py-2.5 text-[15px] font-bold text-[#0F3D91] placeholder:font-normal placeholder:text-[#64748B] tabular-nums"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="qp-vault-bay"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                >
                  Ngăn két sắt / Ô kho PCCC (Tùy chọn)
                </label>
                <input
                  id="qp-vault-bay"
                  type="text"
                  maxLength={64}
                  value={vaultBayCode}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setVaultBayCode(e.target.value);
                  }}
                  placeholder={`Để trống để tự gán (${categoryMeta.defaultVaultBayPrefix})`}
                  className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-bold text-[#0F172A] placeholder:font-normal placeholder:text-[#64748B] tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* STEP 3: LOAN TERMS & DISBURSEMENT */}
          <section className="bank-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F1F5F9] pb-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F3D91] text-sm font-extrabold text-white">
                  3
                </span>
                <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                  Giá Trị Thẩm Định, Hạn Mức Giải Ngân &amp; Kênh Chi Tiền
                </h2>
              </div>
              <span className="text-sm font-bold text-[#475569] tabular-nums whitespace-nowrap">
                Trần LTV cho vay &le; 85% giá trị thẩm định
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Col 1: Appraised Value (Live thousands separator, rejects '-' & ',') */}
              <div className="min-w-0">
                <label
                  htmlFor="qp-appraised"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A] whitespace-nowrap"
                >
                  Giá trị thẩm định thực tế *
                </label>
                <input
                  id="qp-appraised"
                  type="text"
                  inputMode="numeric"
                  required
                  data-numeric="true"
                  value={formatLiveVndDigits(appraisedValueRaw)}
                  onChange={(e) => {
                    const parsed = parseVndInputWithGuard(e.target.value);
                    setVndInputWarning(parsed.warning);
                    if (parsed.digits !== null) {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setAppraisedValueRaw(parsed.digits);
                    }
                  }}
                  placeholder="Nhập giá thẩm định (VNĐ)"
                  className="pos-input bank-focus min-h-[48px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-[15px] font-bold text-[#0F172A] tabular-nums"
                />
                <p className="mt-1.5 text-sm text-[#475569] tabular-nums">
                  Định giá:{' '}
                  <strong className="text-[#0F172A] whitespace-nowrap">
                    {formatVnd(pricingPreview.appraisedMoney)}
                  </strong>
                </p>
              </div>

              {/* Col 2: Principal (Live thousands separator, rejects '-' & ',') */}
              <div className="min-w-0">
                <label
                  htmlFor="qp-principal"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A] whitespace-nowrap"
                >
                  Thực nhận giải ngân *
                </label>
                <input
                  id="qp-principal"
                  type="text"
                  inputMode="numeric"
                  required
                  data-numeric="true"
                  value={formatLiveVndDigits(principalRaw)}
                  onChange={(e) => {
                    const parsed = parseVndInputWithGuard(e.target.value);
                    setVndInputWarning(parsed.warning);
                    if (parsed.digits !== null) {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setPrincipalRaw(parsed.digits);
                    }
                  }}
                  placeholder="Nhập số tiền vay (VNĐ)"
                  className="pos-input bank-focus min-h-[48px] w-full min-w-0 rounded-xl border-2 border-[#0F3D91] bg-[#EEF4FF]/60 px-3.5 text-lg font-extrabold text-[#0F3D91] placeholder:text-[15px] placeholder:font-normal placeholder:text-[#64748B] tabular-nums"
                />
                <p className="mt-1.5 text-sm text-[#475569] tabular-nums">
                  Thành tiền:{' '}
                  <strong className="text-[#0F172A] whitespace-nowrap">
                    {formatVnd(pricingPreview.principalMoney)}
                  </strong>
                </p>
              </div>

              {/* Col 3: Term Months (L8 & H1: Uses policy.cycleDays and rotates key on edit) */}
              <div className="min-w-0">
                <label
                  htmlFor="qp-term"
                  className="mb-1.5 block text-sm font-bold text-[#0F172A] whitespace-nowrap"
                >
                  Kỳ hạn hợp đồng *
                </label>
                <select
                  id="qp-term"
                  value={termMonths}
                  onChange={(e) => {
                    rotateIdempotencyKeyOnConfirmedEdit();
                    setTermMonths(Number(e.target.value));
                  }}
                  className="pos-input min-h-[48px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-3.5 pr-10 text-[15px] font-bold text-[#0F172A]"
                >
                  <option value={1}>1 kỳ ({pricingPreview.policy.cycleDays} ngày)</option>
                  <option value={3}>3 kỳ ({pricingPreview.policy.cycleDays * 3} ngày)</option>
                  <option value={6}>6 kỳ ({pricingPreview.policy.cycleDays * 6} ngày)</option>
                </select>
                <p className="mt-1.5 text-sm text-[#475569]">
                  Miễn phạt trả gốc sớm (tính tối thiểu {pricingPreview.policy.minimumChargeDays}{' '}
                  ngày)
                </p>
              </div>

              {vndInputWarning && (
                <div
                  role="alert"
                  className="md:col-span-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-950"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                  <span>{vndInputWarning}</span>
                </div>
              )}

              {/* Quick Principal Presets */}
              <div className="md:col-span-3 flex flex-wrap items-center gap-2 pt-1">
                <span className="text-sm font-semibold text-[#475569]">Gợi ý số tiền vay:</span>
                {categoryMeta.quickPrincipalOptionsVnd.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={formFieldsLocked}
                    onClick={() => {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setVndInputWarning(null);
                      setPrincipalRaw(preset);
                    }}
                    className="pos-btn bank-focus inline-flex min-h-[44px] items-center rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-sm font-bold text-[#334155] hover:border-[#0F3D91] hover:text-[#0F3D91] tabular-nums whitespace-nowrap"
                  >
                    {formatVndShort(preset)}
                  </button>
                ))}
              </div>

              {/* Disbursement Channel Toggle */}
              <div className="md:col-span-3 pt-1">
                <span className="mb-2 block text-sm font-bold text-[#0F172A]">
                  Kênh chi tiền giải ngân (Hạch toán tự động vào Sổ Cái Kép) *
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={formFieldsLocked}
                    onClick={() => {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setDisbursementChannel(DisbursementChannel.BANK_TRANSFER);
                    }}
                    className={`pos-btn bank-focus flex min-h-[60px] items-center gap-3.5 rounded-xl border p-3.5 text-left ${
                      disbursementChannel === DisbursementChannel.BANK_TRANSFER
                        ? 'border-[#0F3D91] bg-[#EEF4FF] ring-1 ring-[#0F3D91]'
                        : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <CreditCard className="h-6 w-6 shrink-0 text-[#0F3D91]" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-[#0F172A]">
                        {DISBURSEMENT_CHANNEL_LABELS[DisbursementChannel.BANK_TRANSFER]}
                      </p>
                      <p className="text-sm text-[#475569]">
                        Nợ TK 1311 / Có TK 1121 • Chuyển khoản chính chủ 24/7
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={formFieldsLocked}
                    onClick={() => {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setDisbursementChannel(DisbursementChannel.BRANCH_CASH);
                    }}
                    className={`pos-btn bank-focus flex min-h-[60px] items-center gap-3.5 rounded-xl border p-3.5 text-left ${
                      disbursementChannel === DisbursementChannel.BRANCH_CASH
                        ? 'border-[#0F3D91] bg-[#EEF4FF] ring-1 ring-[#0F3D91]'
                        : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <Banknote className="h-6 w-6 shrink-0 text-emerald-700" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-[#0F172A]">
                        {DISBURSEMENT_CHANNEL_LABELS[DisbursementChannel.BRANCH_CASH]}
                      </p>
                      <p className="text-sm text-[#475569]">
                        Nợ TK 1311 / Có TK 1111 • Chi trực tiếp từ két quỹ PGD
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {disbursementChannel === DisbursementChannel.BANK_TRANSFER && (
                <div className="md:col-span-3 min-w-0">
                  <label
                    htmlFor="qp-bank-info"
                    className="mb-1.5 block text-sm font-bold text-[#0F172A]"
                  >
                    Ngân hàng &amp; Số tài khoản thụ hưởng chính chủ của Khách hàng *
                  </label>
                  <input
                    id="qp-bank-info"
                    type="text"
                    required
                    maxLength={180}
                    autoComplete="off"
                    value={bankAccountInfo}
                    onChange={(e) => {
                      rotateIdempotencyKeyOnConfirmedEdit();
                      setBankAccountInfo(e.target.value);
                    }}
                    placeholder="VD: Tên ngân hàng - Số tài khoản - Chủ tài khoản (in hoa)"
                    className="pos-input min-h-[46px] w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] font-semibold text-[#0F172A] tabular-nums"
                  />
                </div>
              )}

              {/* Explicit Counter Verification Checkboxes */}
              <div className="md:col-span-3 space-y-2.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
                <p className="text-sm font-extrabold text-[#0F172A]">
                  Cam kết kiểm soát nghiệp vụ trước khi phát hành hợp đồng *
                </p>
                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg p-1.5 text-sm text-[#334155] hover:bg-white">
                  <input
                    type="checkbox"
                    checked={verifiedKycChip}
                    onChange={(e) => setVerifiedKycChip(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded border-[#94A3B8] accent-[#0F3D91]"
                  />
                  <span>
                    Đã trực tiếp kiểm tra, đối chiếu khớp đúng{' '}
                    <strong className="text-[#0F172A]">bản gốc CCCD gắn chip chính chủ</strong> của
                    khách hàng cầm cố.
                  </span>
                </label>
                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg p-1.5 text-sm text-[#334155] hover:bg-white">
                  <input
                    type="checkbox"
                    checked={verifiedAssetSerial}
                    onChange={(e) => setVerifiedAssetSerial(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded border-[#94A3B8] accent-[#0F3D91]"
                  />
                  <span>
                    Đã trực tiếp kiểm định tình trạng vật lý, chốt ODO và đối chiếu khớp đúng{' '}
                    <strong className="text-[#0F172A]">Số khung / Biển số / Serial / IMEI</strong>{' '}
                    trên tài sản.
                  </span>
                </label>
              </div>
            </div>
          </section>
        </fieldset>

        {/* RIGHT STICKY COLUMN: REAL-TIME POLICY SNAPSHOT PANEL */}
        <aside className="xl:col-span-4 min-w-0">
          <div className="bank-panel xl:sticky xl:top-[76px] space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5 shrink-0 text-[#0F3D91]" />
                <h2 className="text-base font-extrabold tracking-tight text-[#0F172A]">
                  Bảng Tính Lãi &amp; Phí Tạm Tính
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-800 whitespace-nowrap">
                <BadgeCheck className="h-4 w-4 shrink-0" />
                BLDS &le;&nbsp;20%/năm
              </span>
            </div>

            {/* Principal Highlight */}
            <div className="rounded-xl border border-[#BFDBFE] bg-[#F8FAFC] p-4">
              <p className="text-sm font-bold text-[#334155]">
                Số tiền giải ngân thực chi cho khách
              </p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#0F3D91] tabular-nums whitespace-nowrap">
                {formatVnd(pricingPreview.principalMoney)}
              </p>
              <p className="mt-1.5 text-sm text-[#475569] tabular-nums">
                Gói chính sách: <strong className="text-[#0F172A]">{categoryMeta.shortLabel}</strong>{' '}
                • Chu kỳ {pricingPreview.policy.cycleDays} ngày
              </p>
              <p className="mt-1 text-sm font-semibold text-[#475569] tabular-nums">
                Trần danh mục:{' '}
                <strong className="text-[#0F172A]">
                  {formatVnd(pricingPreview.categoryMax.toString())}
                </strong>
              </p>
            </div>

            {/* Separated GL Charge Breakdown */}
            <div className="divide-y divide-[#E2E8F0] text-sm tabular-nums">
              <div className="pb-2.5">
                <p className="text-sm font-bold text-[#334155]">
                  Bóc tách lãi &amp; phí 1 kỳ ({pricingPreview.policy.cycleDays} ngày)
                </p>
              </div>

              <div className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A]">1. Lãi trong hạn (TK 5151)</p>
                  <p className="text-sm font-semibold text-emerald-700">
                    {pricingPreview.annualRatePct}%/năm (Trần BLDS 20%)
                  </p>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[#0F172A] whitespace-nowrap">
                  {formatVnd(pricingPreview.cycleCharges.statutoryInterest)}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A]">2. Phí thẩm định TS (TK 5113)</p>
                  <p className="text-sm text-[#475569]">
                    {pricingPreview.appraisalPct}% / {pricingPreview.policy.cycleDays} ngày
                  </p>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[#0F172A] whitespace-nowrap">
                  {formatVnd(pricingPreview.cycleCharges.appraisalFee)}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A]">3. Phí bảo quản kho két (TK 5114)</p>
                  <p className="text-sm text-[#475569]">
                    {pricingPreview.storagePct}% / {pricingPreview.policy.cycleDays} ngày
                  </p>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[#0F172A] whitespace-nowrap">
                  {formatVnd(pricingPreview.cycleCharges.storageFee)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3">
                <span className="text-[15px] font-extrabold text-[#0F172A]">
                  Tổng đóng kỳ {pricingPreview.policy.cycleDays} ngày:
                </span>
                <span className="shrink-0 text-lg font-extrabold text-[#991B1B] whitespace-nowrap">
                  {formatVnd(pricingPreview.cycleCharges.totalCharge)}
                </span>
              </div>
            </div>

            {/* Early Redemption & Custody Protection Summary */}
            <div className="space-y-2 border-t border-[#E2E8F0] pt-3.5 text-sm text-[#334155] tabular-nums">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  Chuộc sớm tối thiểu ({pricingPreview.policy.minimumChargeDays} ngày):
                </span>
                <strong className="shrink-0 text-[#0F3D91] whitespace-nowrap">
                  {formatVnd(pricingPreview.minEarlyCharges.totalCharge)}
                </strong>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">Thời gian ân hạn quá kỳ:</span>
                <strong className="shrink-0 text-[#0F172A] whitespace-nowrap">
                  {pricingPreview.policy.gracePeriodDays} ngày
                </strong>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">Hạn mức cam kết bảo quản (150% gốc):</span>
                <strong className="shrink-0 text-emerald-800 whitespace-nowrap">
                  {formatVnd(pricingPreview.insurance150)}
                </strong>
              </div>
            </div>

            {pricingPreview.isLtvExceeded && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-[#991B1B]"
              >
                Số tiền giải ngân vượt trần LTV 85% giá trị thẩm định tài sản!
              </div>
            )}
            {pricingPreview.isCategoryCapExceeded && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-[#991B1B]"
              >
                Số tiền giải ngân vượt trần tối đa danh mục {categoryMeta.shortLabel} (
                {formatVnd(pricingPreview.categoryMax.toString())})!
              </div>
            )}

            {reconciliationRequired ? (
              <button
                type="button"
                disabled={isReconciling || !isApiLive}
                onClick={() => void handleSafeReconcileAndRetry()}
                className="bank-btn bank-btn-accent bank-focus min-h-[48px] w-full text-base disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-5 w-5 shrink-0 ${isReconciling ? 'animate-spin' : ''}`}
                />
                <span>
                  {isReconciling ? 'Đang đối chiếu...' : 'Kiểm tra & Gửi lại an toàn'}
                </span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !isApiLive ||
                  !pricingPreview.isCapCompliant ||
                  pricingPreview.isLtvExceeded ||
                  pricingPreview.isCategoryCapExceeded
                }
                className="bank-btn bank-btn-primary bank-focus min-h-[48px] w-full text-base disabled:opacity-50"
              >
                <ShieldCheck className="h-5 w-5 shrink-0" />
                <span>
                  {isSubmitting ? 'Đang giải ngân & lưu sổ...' : 'Kiểm tra & Phát hành Hợp đồng'}
                </span>
              </button>
            )}

            <p className="text-center text-sm text-[#475569]">
              Tự động sinh mã <strong className="text-[#0F172A] whitespace-nowrap">HD-446-XXXX</strong>,
              tem tuần tự, bút toán kép Nợ/Có và dòng sổ{' '}
              <strong className="text-[#0F172A]">Mẫu ĐK13</strong> ({BRAND_446.brandName}).
            </p>
          </div>
        </aside>
      </form>

      {/* Disbursement Confirmation Modal */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-disburse-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setConfirmOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[20px] border border-[var(--bank-line-strong)] bg-white shadow-[var(--shadow-pop)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
              <div className="min-w-0">
                <h2
                  id="confirm-disburse-title"
                  className="text-lg font-extrabold tracking-tight text-[#0F172A]"
                >
                  Xác Nhận Giải Ngân &amp; Khóa Niêm Phong Két
                </h2>
                <p className="mt-0.5 text-sm text-[#475569]">
                  Đối chiếu lần cuối thông tin khách hàng &amp; tài khoản nhận tiền trước khi ghi Sổ
                  Cái
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmOpen(false)}
                aria-label="Đóng cửa sổ xác nhận"
                data-modal-autofocus
                className="pos-btn bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-[15px] tabular-nums">
              <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm">
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Khách hàng (CCCD):</span>
                  <strong className="text-right text-[#0F172A]">
                    {customerName.trim()} ({customerCccd.trim()})
                  </strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Số điện thoại đăng ký:</span>
                  <strong className="text-right text-[#0F3D91]">{customerPhone.trim()}</strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Tài sản &amp; Serial:</span>
                  <strong className="min-w-0 break-all text-right text-[#0F172A]">
                    {collateralDescription.trim()} ({serialOrChassis.trim()})
                  </strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Tem &amp; Ngăn két:</span>
                  <strong className="text-right text-[#0F3D91]">
                    {sealBarcode.trim() || 'Tự động cấp #SEAL-446'} •{' '}
                    {vaultBayCode.trim() || `Tự động (${categoryMeta.defaultVaultBayPrefix})`}
                  </strong>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Kênh chi tiền:</span>
                  <strong className="text-right text-[#0F172A]">
                    {DISBURSEMENT_CHANNEL_LABELS[disbursementChannel]}
                  </strong>
                </div>
                {disbursementChannel === DisbursementChannel.BANK_TRANSFER && (
                  <div className="flex justify-between gap-3 py-2">
                    <span className="text-[#475569]">TK thụ hưởng khách hàng:</span>
                    <strong className="min-w-0 break-words text-right text-[#0F3D91]">
                      {bankAccountInfo.trim()}
                    </strong>
                  </div>
                )}
                <div className="flex justify-between gap-3 py-2">
                  <span className="text-[#475569]">Giá trị thẩm định:</span>
                  <strong className="text-[#0F172A]">
                    {formatVnd(pricingPreview.appraisedMoney)}
                  </strong>
                </div>
                <div className="flex justify-between gap-3 pt-2.5 text-base">
                  <span className="font-extrabold text-[#0F172A]">Thực chi giải ngân:</span>
                  <strong className="text-lg font-extrabold text-[#991B1B]">
                    {formatVnd(pricingPreview.principalMoney)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmOpen(false)}
                  className="bank-btn bank-btn-ghost bank-focus px-5 text-sm"
                >
                  Kiểm tra lại
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || !isApiLive}
                  onClick={() => void executeDisbursement()}
                  className="bank-btn bank-btn-accent bank-focus px-5 text-base disabled:opacity-50 whitespace-nowrap tabular-nums"
                >
                  {isSubmitting
                    ? 'Đang hạch toán...'
                    : `Xác nhận chi tiền & Mở HĐ — ${formatVnd(pricingPreview.principalMoney)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuickPawnCounterPage() {
  return (
    <Suspense
      fallback={
        <div className="bank-card p-10 text-center text-base font-semibold text-[#475569]">
          Đang khởi tạo Bàn Lập Hợp Đồng Cầm Cố Nhanh (&lt; 10 phút)...
        </div>
      }
    >
      <QuickPawnOriginationForm />
    </Suspense>
  );
}
