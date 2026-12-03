'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BRAND_446, StaffRole } from '@webcamdo/contracts';
import { STAFF_ROLE_LABELS } from '@webcamdo/ui/pos';
import { canRoleAccessPosPath } from '@/lib/pos-auth-cookie';
import {
  CUSTOMER_PORTAL_URL,
  changePosStaffPassword,
  logoutAllPosStaffSessions,
  logoutPosStaff,
  resolveCustomerPortalUrl,
} from '@/lib/pos-api';
import { ALL_POS_BRANCH_IDS } from '@/lib/pos-constants';
import { usePosSession } from './pos-session-context';
import {
  AlertTriangle,
  BookOpenCheck,
  Building2,
  Clock,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly sublabel: string;
  readonly group: 'COUNTER' | 'ERP';
  readonly badgeText?: string;
  readonly roles?: readonly StaffRole[];
  readonly icon: typeof LayoutDashboard;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: '/',
    label: 'Tổng quan Quầy & Lead',
    sublabel: 'Hàng đợi SLA 3 phút & KPI PGD',
    group: 'COUNTER',
    badgeText: 'SLA 3p',
    icon: LayoutDashboard,
  },
  {
    href: '/quick-pawn',
    label: 'Lập HĐ Cầm cố Nhanh',
    sublabel: 'Định danh, dán tem & giải ngân',
    group: 'COUNTER',
    badgeText: '<10p',
    roles: [
      StaffRole.TELLER,
      StaffRole.APPRAISER,
      StaffRole.BRANCH_MANAGER,
      StaffRole.SUPER_ADMIN,
    ],
    icon: FilePlus2,
  },
  {
    href: '/contracts',
    label: 'Danh sách HĐ & Tất toán',
    sublabel: 'Gia hạn kỳ, tất toán & khóa kho',
    group: 'COUNTER',
    icon: FileSpreadsheet,
  },
  {
    href: '/vault',
    label: 'Kho Két Sắt & Tem Vỡ',
    sublabel: 'Mã tem #SEAL-446 & định vị ngăn két',
    group: 'COUNTER',
    icon: LockKeyhole,
  },
  {
    href: '/accounting',
    label: 'Sổ Cái Kép & VietQR',
    sublabel: 'Hạch toán Nợ = Có & đối soát NH',
    group: 'ERP',
    roles: [
      StaffRole.BRANCH_MANAGER,
      StaffRole.HO_ACCOUNTANT,
      StaffRole.REGIONAL_DIRECTOR,
      StaffRole.SUPER_ADMIN,
    ],
    icon: Landmark,
  },
  {
    href: '/compliance',
    label: 'Sổ Quản Lý ANTT (ĐK13)',
    sublabel: 'Nghị định 96/2016 xuất trình CA',
    group: 'ERP',
    roles: [
      StaffRole.TELLER,
      StaffRole.BRANCH_MANAGER,
      StaffRole.HO_ACCOUNTANT,
      StaffRole.REGIONAL_DIRECTOR,
      StaffRole.SUPER_ADMIN,
    ],
    icon: BookOpenCheck,
  },
] as const;

function isInteractiveInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

function useDialogFocusTrap(
  isOpen: boolean,
  isBusy: boolean,
  onClose: () => void,
  dialogRef: React.RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!isOpen) return;
    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raf = requestAnimationFrame(() => {
      const target =
        dialogRef.current?.querySelector<HTMLElement>('[data-modal-autofocus]') ??
        dialogRef.current?.querySelector<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]',
        );
      target?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      opener?.focus();
    };
  }, [isOpen, dialogRef]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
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
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isBusy, onClose, dialogRef]);
}

export function PosOperationalShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    branches,
    canAccessAllBranches,
    selectedBranchId,
    setSelectedBranchId,
    activeOperator,
    authenticatedStaff,
    setAuthenticatedStaff,
    logout,
    apiConnectionState,
  } = usePosSession();

  const [vnClock, setVnClock] = useState<string>('');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [portalUrl, setPortalUrl] = useState<string>(CUSTOMER_PORTAL_URL);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [shellError, setShellError] = useState<string | null>(null);

  // Staff Account & Security Modal State
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmNewPassword, setConfirmNewPassword] = useState<string>('');
  const [isAccountSubmitting, setIsAccountSubmitting] = useState<boolean>(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);
  const accountModalRef = useRef<HTMLDivElement | null>(null);

  const isLoginRoute = pathname === '/login';
  const canAccessQuickPawn = Boolean(
    activeOperator && canRoleAccessPosPath(activeOperator.role, '/quick-pawn'),
  );
  const mustChangePassword = Boolean(
    (authenticatedStaff as { mustChangePassword?: boolean } | null)?.mustChangePassword,
  );

  useDialogFocusTrap(mobileNavOpen, false, () => setMobileNavOpen(false), mobileDrawerRef);
  useDialogFocusTrap(
    accountModalOpen,
    isAccountSubmitting,
    () => setAccountModalOpen(false),
    accountModalRef,
  );

  useEffect(() => {
    if (isLoginRoute) return;
    setPortalUrl(resolveCustomerPortalUrl());
    const updateClock = () => {
      setVnClock(
        new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(new Date()),
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [isLoginRoute]);

  useEffect(() => {
    setMobileNavOpen(false);
    setShellError(null);
  }, [pathname]);

  // Keyboard shortcuts Alt+N -> /quick-pawn, Alt+L -> / using physical `event.code` & disabled when any dialog is open
  useEffect(() => {
    if (isLoginRoute || !activeOperator) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey) {
        return;
      }
      if (isInteractiveInputTarget(event.target)) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) {
        return;
      }
      if (event.altKey && event.code === 'KeyN') {
        if (!canAccessQuickPawn || pathname === '/quick-pawn') {
          return;
        }
        event.preventDefault();
        router.push('/quick-pawn');
      } else if (event.altKey && event.code === 'KeyL') {
        if (pathname === '/') {
          return;
        }
        event.preventDefault();
        router.push('/');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router, isLoginRoute, activeOperator, canAccessQuickPawn, pathname]);

  const permittedNavItems = useMemo(() => {
    if (!activeOperator) {
      return [];
    }
    return NAV_ITEMS.filter((item) => {
      if (!canRoleAccessPosPath(activeOperator.role, item.href)) {
        return false;
      }
      if (item.roles && !item.roles.includes(activeOperator.role)) {
        return false;
      }
      return true;
    });
  }, [activeOperator]);

  const allBranchesOptionLabel = useMemo(() => {
    if (branches.length >= ALL_POS_BRANCH_IDS.length) {
      return `${BRAND_446.brandName} — 446 Bà Hạt`;
    }
    return `Tất cả điểm phụ trách (${branches.length})`;
  }, [branches.length]);

  const selectedBranchTitle = useMemo(() => {
    if (selectedBranchId === 'ALL') {
      return allBranchesOptionLabel;
    }
    const matched = branches.find((b) => b.id === selectedBranchId);
    if (!matched) {
      return 'Chọn cửa hàng';
    }
    return `${matched.name} (${matched.cityName})`;
  }, [branches, selectedBranchId, allBranchesOptionLabel]);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  // Never render fake operator identity or mount protected screens before /api/auth/me resolves
  if (!activeOperator) {
    return (
      <div className="min-h-screen bg-[var(--bank-canvas)] px-4 py-12 flex items-center justify-center">
        <div className="bank-card w-full max-w-md p-6 text-center space-y-3">
          <p className="text-lg font-extrabold tracking-tight text-[#0F3D91]">
            {BRAND_446.brandName} POS
          </p>
          <p className="text-base font-extrabold text-[#0F172A]">
            Đang xác thực phiên ca trực nhân sự...
          </p>
          <p className="text-sm text-[#475569]">
            Kiểm tra quyền truy cập &amp; kết nối an toàn tới {BRAND_446.brandName}.
          </p>
        </div>
      </div>
    );
  }

  const counterNav = permittedNavItems.filter((item) => item.group === 'COUNTER');
  const erpNav = permittedNavItems.filter((item) => item.group === 'ERP');
  const isChecking = apiConnectionState === 'checking';
  const isOffline = apiConnectionState === 'offline';
  const isOverlayOpen = mobileNavOpen || accountModalOpen;

  const openAccountModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setAccountError(null);
    setAccountModalOpen(true);
  };

  // Surface logout errors instead of silently bouncing /login -> /
  const handleLogoutClick = async () => {
    setShellError(null);
    setIsLoggingOut(true);
    try {
      await logout();
    } catch (err) {
      setShellError(
        err instanceof Error
          ? err.message
          : 'Đăng xuất chưa thành công — vui lòng kiểm tra kết nối mạng và thử lại.',
      );
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleChangePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAccountError(null);

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setAccountError('Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.');
      return;
    }
    if (newPassword.length < 12) {
      setAccountError('Mật khẩu mới phải có tối thiểu 12 ký tự.');
      return;
    }
    if (new Set(newPassword).size < 6) {
      setAccountError('Mật khẩu mới cần có ít nhất 6 ký tự khác nhau để đảm bảo độ mạnh.');
      return;
    }
    if (newPassword === currentPassword) {
      setAccountError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAccountError('Mật khẩu xác nhận nhập lại không khớp.');
      return;
    }

    setIsAccountSubmitting(true);
    try {
      await changePosStaffPassword({
        currentPassword,
        newPassword,
      });
      await logoutPosStaff().catch(() => {});
      setAccountModalOpen(false);
      setAuthenticatedStaff(null);
      router.replace('/login?pwChanged=1');
    } catch (err) {
      setAccountError(
        err instanceof Error ? err.message : 'Không thể đổi mật khẩu. Vui lòng thử lại.',
      );
    } finally {
      setIsAccountSubmitting(false);
    }
  };

  const handleLogoutAllSessions = async () => {
    setAccountError(null);
    setIsAccountSubmitting(true);
    try {
      await logoutAllPosStaffSessions();
      await logoutPosStaff();
      setAccountModalOpen(false);
      setAuthenticatedStaff(null);
      router.replace('/login');
    } catch (err) {
      setAccountError(
        err instanceof Error
          ? err.message
          : 'Không thể thu hồi toàn bộ phiên đăng nhập. Vui lòng kiểm tra kết nối và thử lại.',
      );
    } finally {
      setIsAccountSubmitting(false);
    }
  };

  const renderNavContent = (onItemClick?: () => void) => (
    <>
      <nav aria-label="Điều hướng Nghiệp vụ POS & ERP" className="flex-1 px-3 py-3 space-y-4">
        {counterNav.length > 0 && (
          <div>
            <p className="px-3 mb-1.5 text-sm font-bold text-[#475569]">
              Nghiệp vụ Quầy PGD
            </p>
            <ul className="space-y-1">
              {counterNav.map((item) => {
                const isActive =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      {...(onItemClick ? { onClick: onItemClick } : {})}
                      className={`relative pos-btn bank-focus flex min-h-[44px] items-start gap-2.5 rounded-xl px-3 py-2 text-left ${
                        isActive
                          ? 'bg-[var(--bank-tint)] text-[var(--bank-navy-ink)]'
                          : 'text-[#334155] bank-row-hover hover:text-[var(--bank-navy)]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--bank-navy)]"
                        />
                      )}
                      <Icon
                        className={`h-5 w-5 mt-0.5 shrink-0 ${
                          isActive ? 'text-[var(--bank-navy)]' : 'text-[#64748B]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[15px] font-semibold leading-snug">
                            {item.label}
                          </span>
                          {item.badgeText && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-sm font-bold tabular-nums shrink-0 whitespace-nowrap ${
                                item.href === '/quick-pawn'
                                  ? 'bg-[var(--bank-tint)] text-[var(--bank-navy)] border border-[var(--bank-line-strong)]'
                                  : 'bg-amber-50 text-[#B45309] border border-amber-300'
                              }`}
                            >
                              {item.badgeText}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm leading-snug text-[#47546A]">
                          {item.sublabel}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {erpNav.length > 0 && (
          <div>
            <p className="px-3 mb-1.5 text-sm font-bold text-[#475569]">
              Kế toán Hội Sở &amp; Pháp chế
            </p>
            <ul className="space-y-1">
              {erpNav.map((item) => {
                const isActive =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      {...(onItemClick ? { onClick: onItemClick } : {})}
                      className={`relative pos-btn bank-focus flex min-h-[44px] items-start gap-2.5 rounded-xl px-3 py-2 text-left ${
                        isActive
                          ? 'bg-[var(--bank-tint)] text-[var(--bank-navy-ink)]'
                          : 'text-[#334155] bank-row-hover hover:text-[var(--bank-navy)]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--bank-navy)]"
                        />
                      )}
                      <Icon
                        className={`h-5 w-5 mt-0.5 shrink-0 ${
                          isActive ? 'text-[var(--bank-navy)]' : 'text-[#64748B]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold leading-snug">
                          {item.label}
                        </span>
                        <p className="mt-0.5 text-sm leading-snug text-[#47546A]">
                          {item.sublabel}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className="px-4 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] space-y-1.5 text-sm text-[#334155]">
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-sm text-[#15803D] font-bold">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Trần lãi BLDS &le; 20%/năm</span>
        </div>
        <div className="space-y-1 tabular-nums">
          <p className="flex items-center gap-1.5 text-sm text-[#0F172A]">
            <PhoneCall className="h-4 w-4 shrink-0 text-[#0F3D91]" />
            <span>
              Trực Hội Sở:{' '}
              <strong className="font-bold text-[#0F3D91] whitespace-nowrap">
                {BRAND_446.hotlinePrimary}
              </strong>
            </span>
          </p>
          <p className="text-sm text-[#475569]">
            CSKH: <strong className="whitespace-nowrap">{BRAND_446.cskhSecondary}</strong>
            {canAccessQuickPawn && (
              <>
                {' '}
                •{' '}
                <kbd className="rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-sm font-semibold text-[#0F172A]">
                  Alt+N
                </kbd>
              </>
            )}
          </p>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bank-canvas)] text-[#0F172A]">
      {/* Desktop Crisp Daylight Banking ERP Sidebar */}
      <aside
        inert={isOverlayOpen ? true : undefined}
        className="no-print hidden lg:flex lg:w-[264px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto bg-white text-[#0F172A] border-r border-[#E2E8F0] flex-col"
      >
        <div className="px-4 py-3.5 border-b border-[#E2E8F0] bg-white">
          <Link href="/" className="bank-focus flex min-h-[44px] items-center min-w-0 rounded-xl">
            <div className="min-w-0">
              <p className="text-[17px] font-extrabold tracking-tight text-[#0F172A] leading-snug whitespace-nowrap">
                {BRAND_446.brandName} POS
              </p>
              <p className="text-sm font-semibold text-[#475569] leading-snug">
                {BRAND_446.headquartersAddress}
              </p>
            </div>
          </Link>
        </div>

        <div className="flex flex-1 flex-col">{renderNavContent()}</div>
      </aside>

      {/* Mobile / Tablet Compact Top Bar (<1024px) */}
      <div
        inert={isOverlayOpen ? true : undefined}
        className="no-print lg:hidden flex items-center justify-between gap-2.5 border-b border-[#E2E8F0] bg-white px-3.5 sm:px-5 py-3"
      >
        <Link href="/" className="bank-focus flex min-h-[44px] items-center min-w-0 rounded-xl">
          <div className="min-w-0">
            <p className="text-base font-extrabold tracking-tight text-[#0F172A] leading-tight whitespace-nowrap">
              {BRAND_446.brandName} POS
            </p>
            <p className="text-sm font-medium text-[#475569] leading-tight">
              {BRAND_446.headquartersAddress}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-expanded={mobileNavOpen}
          aria-label="Mở menu điều hướng nghiệp vụ POS"
          className="bank-focus inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm font-bold text-[#0F3D91]"
        >
          <Menu className="h-4 w-4 shrink-0" />
          <span>Menu</span>
        </button>
      </div>

      {/* Mobile / Tablet Slide-Over Overlay Drawer (Focus Trap + Autofocus + Restore) */}
      {mobileNavOpen && (
        <div
          ref={mobileDrawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng POS & ERP"
          className="no-print fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex h-full w-[296px] max-w-[85vw] flex-col overflow-y-auto bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3.5">
              <div className="min-w-0">
                <span className="text-base font-extrabold text-[#0F172A] whitespace-nowrap">
                  {BRAND_446.brandName} POS
                </span>
              </div>
              <button
                type="button"
                data-modal-autofocus
                onClick={() => setMobileNavOpen(false)}
                aria-label="Đóng menu điều hướng POS"
                className="bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 flex-col">
              {renderNavContent(() => setMobileNavOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Main Workstation Area */}
      <div inert={isOverlayOpen ? true : undefined} className="flex-1 flex flex-col min-w-0">
        {/* Single-Row Desktop Sticky Topbar */}
        <header className="no-print lg:sticky lg:top-0 z-30 border-b border-[var(--bank-line)] bg-white px-3.5 sm:px-5 py-2.5 text-[#0F172A]">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-3">
            {/* Left: Scoped Branch Selector + API Status + VN Clock */}
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 min-w-0">
              <div
                className="flex items-center gap-2 overflow-hidden rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] pl-2.5 min-h-[44px] min-w-0 flex-1 sm:flex-initial"
                title={selectedBranchTitle}
              >
                <Building2 className="h-4 w-4 text-[#0F3D91] shrink-0" />
                <label htmlFor="pos-branch-select" className="sr-only">
                  Chọn Phòng Giao Dịch
                </label>
                <select
                  id="pos-branch-select"
                  value={selectedBranchId}
                  title={selectedBranchTitle}
                  disabled={!canAccessAllBranches && branches.length <= 1}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="bank-focus min-w-0 flex-1 bg-transparent py-1.5 pl-0.5 pr-8 text-[15px] font-bold text-[#0F172A] focus:outline-none cursor-pointer disabled:cursor-default w-full sm:w-auto lg:max-w-[270px] xl:max-w-[320px] truncate"
                >
                  {canAccessAllBranches && (
                    <option value="ALL" className="bg-white text-[#0F172A]">
                      {allBranchesOptionLabel}
                    </option>
                  )}
                  {branches.map((branch) => {
                    const shortName = branch.name.split(/\s*[—–-]\s*/)[0]?.trim() || branch.name;
                    return (
                      <option
                        key={branch.id}
                        value={branch.id}
                        className="bg-white text-[#0F172A]"
                      >
                        {shortName} ({branch.cityName})
                      </option>
                    );
                  })}
                </select>
              </div>

              <span
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-sm font-bold tabular-nums whitespace-nowrap ${
                  isChecking
                    ? 'border-[var(--bank-line-strong)] bg-[#F8FAFC] text-[#475569]'
                    : isOffline
                      ? 'border-red-300 bg-red-50 text-[#991B1B]'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
                title="Trạng thái kết nối tới Core API nội bộ"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    isChecking
                      ? 'bg-slate-400 animate-pulse'
                      : isOffline
                        ? 'bg-[#991B1B]'
                        : 'bg-emerald-500'
                  }`}
                />
                <span>
                  {isChecking ? 'Đang kiểm tra...' : isOffline ? 'Mất kết nối API' : 'Trực tuyến'}
                </span>
              </span>

              {vnClock && (
                <span className="hidden 2xl:inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-sm font-semibold text-[#0F3D91] tabular-nums whitespace-nowrap">
                  <Clock className="h-4 w-4 shrink-0 text-[#0F3D91]" />
                  {vnClock}
                </span>
              )}
            </div>

            {/* Right: Authenticated Staff Account Button + Logout + Portal Link + Quick Origination */}
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={openAccountModal}
                aria-haspopup="dialog"
                className="pos-btn bank-focus flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 min-h-[44px] w-full sm:w-auto shrink-0 hover:border-[#0F3D91] hover:bg-[#EEF4FF]/60"
                title={`${STAFF_ROLE_LABELS[activeOperator.role] ?? activeOperator.role}: ${activeOperator.fullName} (${activeOperator.staffCode}) — Nhấn để đổi mật khẩu hoặc quản lý phiên`}
              >
                <UserCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                <span className="text-sm font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                  {activeOperator.fullName}
                </span>
                <span className="hidden 2xl:inline-block rounded bg-[#EEF4FF] px-1.5 py-0.5 text-sm font-semibold text-[#0F3D91] tabular-nums whitespace-nowrap">
                  {activeOperator.staffCode}
                </span>
                <KeyRound className="h-3.5 w-3.5 text-[#0F3D91] shrink-0 ml-auto sm:ml-0" />
              </button>

              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => void handleLogoutClick()}
                className="pos-btn bank-focus inline-flex min-h-[44px] flex-1 sm:flex-initial shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-bold text-[#334155] hover:border-red-300 hover:bg-red-50 hover:text-[#991B1B] disabled:opacity-50 whitespace-nowrap"
                title="Đăng xuất phiên làm việc POS"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>{isLoggingOut ? 'Đang thoát...' : 'Đăng xuất'}</span>
              </button>

              <a
                href={portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pos-btn bank-focus hidden 2xl:inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] whitespace-nowrap"
              >
                <span>Cổng Khách hàng</span>
                <ExternalLink className="h-4 w-4 shrink-0 text-[#0F3D91]" />
              </a>

              {canAccessQuickPawn && (
                <Link
                  href="/quick-pawn"
                  className="pos-btn bank-btn bank-btn-primary bank-focus inline-flex flex-1 sm:flex-initial shrink-0 items-center justify-center gap-1.5 px-3.5 whitespace-nowrap"
                >
                  <FilePlus2 className="h-4 w-4 shrink-0" />
                  <span>Lập HĐ Nhanh</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Logout / Shell Action Error Banner */}
        {shellError && (
          <div
            role="alert"
            className="no-print border-b border-red-300 bg-red-50 px-4 sm:px-5 py-2.5 text-sm font-bold text-[#991B1B]"
          >
            <div className="mx-auto flex max-w-[1640px] items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <span>{shellError}</span>
              </div>
              <button
                type="button"
                onClick={() => setShellError(null)}
                className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 text-sm underline"
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        {/* Non-Blocking Warning Banner when `mustChangePassword === true` */}
        {mustChangePassword && (
          <div
            role="status"
            className="no-print border-b border-amber-300 bg-amber-50 px-4 sm:px-5 py-2 text-sm font-bold text-amber-950"
          >
            <div className="mx-auto flex max-w-[1640px] flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <ShieldAlert className="h-5 w-5 shrink-0 text-[#B45309]" />
                <span>
                  Tài khoản đang dùng mật khẩu khởi tạo — vui lòng đổi mật khẩu cá nhân để bảo vệ an
                  toàn ca trực.
                </span>
              </div>
              <button
                type="button"
                onClick={openAccountModal}
                className="pos-btn bank-focus inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3.5 py-1.5 text-sm font-bold text-[#0F3D91] hover:bg-[#EEF4FF] whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4 shrink-0" />
                <span>Đổi mật khẩu ngay</span>
              </button>
            </div>
          </div>
        )}

        {/* Prominent Offline Safety Lock Banner (Clean Sentence Case) */}
        {isOffline && (
          <div
            role="alert"
            className="no-print border-b border-red-300 bg-red-50 px-4 sm:px-5 py-3 text-sm font-bold text-[#991B1B]"
          >
            <div className="mx-auto flex max-w-[1640px] items-start sm:items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Cảnh báo mất kết nối Core API — Hệ thống đã tạm khóa mọi thao tác thu/chi tiền mặt,
                lập hợp đồng và xuất kho tài sản cho đến khi đường truyền trực tuyến trở lại.
              </span>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-3.5 sm:p-5 max-w-[1640px] w-full mx-auto">{children}</main>
      </div>

      {/* Staff Account & Session Security Modal */}
      {accountModalOpen && (
        <div
          ref={accountModalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pos-account-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isAccountSubmitting) {
              setAccountModalOpen(false);
            }
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[20px] border border-[var(--bank-line-strong)] bg-white shadow-[var(--shadow-pop)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
              <div className="min-w-0">
                <h2
                  id="pos-account-modal-title"
                  className="text-lg font-extrabold tracking-tight text-[#0F172A]"
                >
                  Tài Khoản Ca Trực &amp; Bảo Mật Phiên Đăng Nhập
                </h2>
                <p className="mt-0.5 text-sm text-[#475569] tabular-nums">
                  {STAFF_ROLE_LABELS[activeOperator.role] ?? activeOperator.role} •{' '}
                  <strong className="text-[#0F3D91]">{activeOperator.fullName}</strong> (
                  {activeOperator.staffCode})
                </p>
              </div>
              <button
                type="button"
                data-modal-autofocus
                disabled={isAccountSubmitting}
                onClick={() => setAccountModalOpen(false)}
                aria-label="Đóng hộp thoại tài khoản"
                className="pos-btn bank-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-5 text-[15px]">
              {accountError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-[#991B1B]"
                >
                  <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                  <span>{accountError}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleChangePasswordSubmit(e)} className="space-y-3.5">
                <h3 className="text-[15px] font-extrabold text-[#0F172A]">
                  1. Đổi mật khẩu xác thực ca trực
                </h3>
                <div>
                  <label
                    htmlFor="pos-acc-current-pw"
                    className="mb-1 block text-sm font-bold text-[#0F172A]"
                  >
                    Mật khẩu hiện tại *
                  </label>
                  <input
                    id="pos-acc-current-pw"
                    type="password"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu đang sử dụng"
                    className="pos-input bank-focus min-h-[46px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pos-acc-new-pw"
                    className="mb-1 block text-sm font-bold text-[#0F172A]"
                  >
                    Mật khẩu mới (tối thiểu 12 ký tự) *
                  </label>
                  <input
                    id="pos-acc-new-pw"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 12 ký tự, bao gồm chữ & số/ký tự đặc biệt"
                    className="pos-input bank-focus min-h-[46px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pos-acc-confirm-pw"
                    className="mb-1 block text-sm font-bold text-[#0F172A]"
                  >
                    Nhập lại mật khẩu mới *
                  </label>
                  <input
                    id="pos-acc-confirm-pw"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Xác nhận khớp mật khẩu mới"
                    className="pos-input bank-focus min-h-[46px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F172A]"
                  />
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={isAccountSubmitting || isOffline}
                    className="bank-btn bank-btn-primary bank-focus min-h-[46px] w-full text-sm disabled:opacity-50"
                  >
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>
                      {isAccountSubmitting
                        ? 'Đang cập nhật mật khẩu...'
                        : 'Cập nhật mật khẩu & Đăng nhập lại'}
                    </span>
                  </button>
                </div>
              </form>

              <div className="border-t border-[#E2E8F0] pt-4 space-y-2.5">
                <h3 className="text-[15px] font-extrabold text-[#0F172A]">
                  2. Thu hồi phiên trên các thiết bị khác
                </h3>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Sử dụng khi kết thúc ca trực trên máy dùng chung hoặc nghi ngờ lộ phiên làm việc.
                  Hệ thống sẽ thu hồi toàn bộ token đang hoạt động của mã nhân sự{' '}
                  <strong className="text-[#0F172A] tabular-nums">{activeOperator.staffCode}</strong>.
                </p>
                <button
                  type="button"
                  disabled={isAccountSubmitting || isOffline}
                  onClick={() => void handleLogoutAllSessions()}
                  className="bank-btn bank-btn-ghost bank-focus min-h-[44px] w-full border-red-300 text-sm text-[#991B1B] hover:border-red-400 hover:bg-red-50 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Đăng xuất khỏi toàn bộ thiết bị</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
