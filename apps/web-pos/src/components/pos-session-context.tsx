'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type {
  AuthenticatedStaffProfileDto,
  BranchLocationDto,
} from '@webcamdo/contracts';
import {
  fetchAuthenticatedPosStaffStatus,
  fetchPosBranches,
  logoutPosStaff,
  POS_UNAUTHORIZED_EVENT,
} from '@/lib/pos-api';
import {
  FALLBACK_BRANCHES,
  type StaffOperatorProfile,
} from '@/lib/pos-constants';

export type ApiConnectionState = 'checking' | 'online' | 'offline';

const API_HEALTH_POLL_INTERVAL_MS = 20_000;

export interface PosSessionContextValue {
  readonly branches: readonly BranchLocationDto[];
  readonly canAccessAllBranches: boolean;
  readonly selectedBranchId: string; // 'ALL' (multi-branch HQ roles) or canonical branchId e.g. 'BR-HCM-Q10'
  readonly setSelectedBranchId: (branchId: string) => void;
  readonly activeCounterBranch: BranchLocationDto;
  readonly activeOperator: StaffOperatorProfile | null;
  readonly isSessionHydrating: boolean;
  readonly authenticatedStaff: AuthenticatedStaffProfileDto | null;
  readonly setAuthenticatedStaff: (staff: AuthenticatedStaffProfileDto | null) => void;
  readonly logout: () => Promise<void>;
  readonly apiConnectionState: ApiConnectionState;
  readonly isApiLive: boolean;
  readonly reportApiHealth: (live: boolean) => void;
}

const PosSessionContext = createContext<PosSessionContextValue | null>(null);

function toOperatorProfile(
  staff: AuthenticatedStaffProfileDto | null,
): StaffOperatorProfile | null {
  if (!staff) {
    return null;
  }
  return {
    id: staff.id,
    fullName: staff.fullName,
    staffCode: staff.staffCode,
    role: staff.role,
    defaultBranchId: staff.homeBranchId,
    accessibleBranchIds: staff.accessibleBranchIds,
  };
}

function mergeStaffProfile(
  prev: AuthenticatedStaffProfileDto | null,
  incoming: AuthenticatedStaffProfileDto,
): AuthenticatedStaffProfileDto {
  const incomingFlag = (incoming as { mustChangePassword?: boolean }).mustChangePassword;
  if (incomingFlag !== undefined) {
    return incoming;
  }
  const prevFlag =
    prev && prev.staffCode === incoming.staffCode
      ? (prev as { mustChangePassword?: boolean }).mustChangePassword
      : undefined;
  if (prevFlag !== undefined) {
    return { ...incoming, mustChangePassword: prevFlag } as AuthenticatedStaffProfileDto;
  }
  return incoming;
}

function buildLoginRedirectWithNext(): string {
  if (typeof window === 'undefined') {
    return '/login';
  }
  const { pathname, search } = window.location;
  if (!pathname || pathname.startsWith('/login')) {
    return '/login';
  }
  const target = `${pathname}${search}`;
  return `/login?next=${encodeURIComponent(target)}&expired=1`;
}

export function PosSessionProvider({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === '/login';

  const [allBranches, setAllBranches] = useState<readonly BranchLocationDto[]>(FALLBACK_BRANCHES);
  const [authenticatedStaff, setAuthenticatedStaffState] =
    useState<AuthenticatedStaffProfileDto | null>(null);
  const [isSessionHydrating, setIsSessionHydrating] = useState<boolean>(!isLoginRoute);
  const [selectedBranchId, setSelectedBranchIdState] = useState<string>('BR-HCM-Q10');
  const [apiConnectionState, setApiConnectionState] = useState<ApiConnectionState>('checking');

  /**
   * Fail-closed Core API health state:
   * Immediately transitions to `'offline'` when a primary fetch fails with network/5xx error,
   * and returns to `'online'` only after a verified live response.
   */
  const reportApiHealth = useCallback((live: boolean) => {
    setApiConnectionState(live ? 'online' : 'offline');
  }, []);

  const applyStaffBranchScope = useCallback((staff: AuthenticatedStaffProfileDto | null) => {
    if (!staff) return;
    if (staff.accessibleBranchIds.length > 1) {
      setSelectedBranchIdState((prev) =>
        prev === 'ALL' || staff.accessibleBranchIds.includes(prev) ? prev : 'ALL',
      );
    } else {
      const onlyBranch = staff.accessibleBranchIds[0] ?? staff.homeBranchId;
      setSelectedBranchIdState(onlyBranch);
    }
  }, []);

  const setAuthenticatedStaff = useCallback(
    (staff: AuthenticatedStaffProfileDto | null) => {
      setAuthenticatedStaffState((prev) => (staff ? mergeStaffProfile(prev, staff) : null));
      setIsSessionHydrating(false);
      applyStaffBranchScope(staff);
    },
    [applyStaffBranchScope],
  );

  // Listen for 401 unauthorized events from POS API client (preserve current path+search, never flash offline)
  useEffect(() => {
    const onUnauthorized = () => {
      const nextLoginUrl = buildLoginRedirectWithNext();
      setAuthenticatedStaffState(null);
      setIsSessionHydrating(false);
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        router.replace(nextLoginUrl);
      }
    };
    window.addEventListener(POS_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(POS_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router]);

  // Hydrate authenticated staff profile & branch list when on protected POS routes
  useEffect(() => {
    if (isLoginRoute) {
      setIsSessionHydrating(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setIsSessionHydrating((prev) => (authenticatedStaff ? prev : true));

    void (async () => {
      const meStatus = await fetchAuthenticatedPosStaffStatus(controller.signal);
      if (!active || controller.signal.aborted) return;
      if (meStatus.status === 'unauthorized') {
        const nextLoginUrl = buildLoginRedirectWithNext();
        setAuthenticatedStaffState(null);
        setIsSessionHydrating(false);
        router.replace(nextLoginUrl);
        return;
      }
      if (meStatus.status === 'authenticated') {
        setAuthenticatedStaffState((prev) => mergeStaffProfile(prev, meStatus.staff));
        applyStaffBranchScope(meStatus.staff);
      }
      setIsSessionHydrating(false);

      const branchRes = await fetchPosBranches(controller.signal);
      if (!active || controller.signal.aborted || branchRes.aborted) return;
      if (branchRes.statusCode !== 401) {
        reportApiHealth(branchRes.isLiveApi);
      }
      if (branchRes.data.length > 0) {
        setAllBranches(branchRes.data);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [isLoginRoute, router, applyStaffBranchScope, reportApiHealth]);

  // Periodic session & health heartbeat via `/api/auth/me` so revoked sessions are detected promptly
  useEffect(() => {
    if (isLoginRoute || !authenticatedStaff) {
      return;
    }
    let active = true;
    let inFlight = false;

    const pollSessionAndHealth = async () => {
      if (inFlight || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) {
        return;
      }
      inFlight = true;
      try {
        const meStatus = await fetchAuthenticatedPosStaffStatus();
        if (!active) return;
        if (meStatus.status === 'unauthorized') {
          const nextLoginUrl = buildLoginRedirectWithNext();
          setAuthenticatedStaffState(null);
          router.replace(nextLoginUrl);
          return;
        }
        if (meStatus.status === 'authenticated') {
          setAuthenticatedStaffState((prev) => mergeStaffProfile(prev, meStatus.staff));
          reportApiHealth(meStatus.liveVerified);
        } else {
          reportApiHealth(false);
        }
      } finally {
        inFlight = false;
      }
    };

    const timer = setInterval(() => {
      void pollSessionAndHealth();
    }, API_HEALTH_POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pollSessionAndHealth();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isLoginRoute, authenticatedStaff, reportApiHealth, router]);

  const activeOperator = useMemo<StaffOperatorProfile | null>(
    () => toOperatorProfile(authenticatedStaff),
    [authenticatedStaff],
  );

  const canAccessAllBranches = Boolean(
    activeOperator && activeOperator.accessibleBranchIds.length > 1,
  );

  const branches = useMemo<readonly BranchLocationDto[]>(() => {
    if (!activeOperator) {
      return [];
    }
    const allowedSet = new Set(activeOperator.accessibleBranchIds);
    const scoped = allBranches.filter((b) => allowedSet.has(b.id));
    return scoped.length > 0 ? scoped : allBranches.slice(0, 1);
  }, [allBranches, activeOperator]);

  const setSelectedBranchId = useCallback(
    (nextBranchId: string) => {
      if (!activeOperator) return;
      if (nextBranchId === 'ALL') {
        if (canAccessAllBranches) {
          setSelectedBranchIdState('ALL');
        }
        return;
      }
      if (activeOperator.accessibleBranchIds.includes(nextBranchId)) {
        setSelectedBranchIdState(nextBranchId);
      }
    },
    [canAccessAllBranches, activeOperator],
  );

  const activeCounterBranch = useMemo<BranchLocationDto>(() => {
    const targetId =
      selectedBranchId === 'ALL'
        ? (activeOperator?.defaultBranchId ?? 'BR-HCM-Q10')
        : selectedBranchId;
    return (
      branches.find((b) => b.id === targetId) ??
      branches[0] ??
      allBranches.find((b) => b.id === targetId) ??
      FALLBACK_BRANCHES[0]!
    );
  }, [branches, allBranches, selectedBranchId, activeOperator]);

  // Propagate logout failure so UI can warn operator instead of silently bouncing /login -> /
  const logout = useCallback(async () => {
    await logoutPosStaff();
    setAuthenticatedStaffState(null);
    setApiConnectionState('checking');
    router.replace('/login');
  }, [router]);

  const isApiLive = apiConnectionState === 'online';

  const value = useMemo<PosSessionContextValue>(
    () => ({
      branches,
      canAccessAllBranches,
      selectedBranchId,
      setSelectedBranchId,
      activeCounterBranch,
      activeOperator,
      isSessionHydrating,
      authenticatedStaff,
      setAuthenticatedStaff,
      logout,
      apiConnectionState,
      isApiLive,
      reportApiHealth,
    }),
    [
      branches,
      canAccessAllBranches,
      selectedBranchId,
      setSelectedBranchId,
      activeCounterBranch,
      activeOperator,
      isSessionHydrating,
      authenticatedStaff,
      setAuthenticatedStaff,
      logout,
      apiConnectionState,
      isApiLive,
      reportApiHealth,
    ],
  );

  return (
    <PosSessionContext.Provider value={value}>
      {children}
    </PosSessionContext.Provider>
  );
}

export function usePosSession(): PosSessionContextValue {
  const ctx = useContext(PosSessionContext);
  if (!ctx) {
    throw new Error('usePosSession must be used within PosSessionProvider');
  }
  return ctx;
}
