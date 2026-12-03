import type {
  AnttDk13RowDto,
  AuthenticatedStaffProfileDto,
  BranchLocationDto,
  ClaimLeadRequestDto,
  CounterSettlementRequestDto,
  CreatePawnContractRequestDto,
  LeadRecordDto,
  LedgerEntryDto,
  PawnContractDetailDto,
  PosDashboardSummaryDto,
  SimulateVietQrSettlementRequestDto,
  SimulateVietQrSettlementResponseDto,
  StaffLoginRequestDto,
  UpdateVaultCustodyRequestDto,
} from '@webcamdo/contracts';

export const POS_UNAUTHORIZED_EVENT = 'camdo446:pos-unauthorized';
const POS_REQUESTED_WITH_HEADER = 'CamDo446-POS';

export class PosApiError extends Error {
  public readonly statusCode: number | undefined;
  public readonly isAmbiguousFailure: boolean;

  public constructor(
    message: string,
    options?: {
      readonly statusCode?: number | undefined;
      readonly isAmbiguousFailure?: boolean | undefined;
    },
  ) {
    super(message);
    this.name = 'PosApiError';
    this.statusCode = options?.statusCode;
    this.isAmbiguousFailure = options?.isAmbiguousFailure ?? false;
  }
}

function notifyUnauthorized(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POS_UNAUTHORIZED_EVENT));
  }
}

export function resolvePosApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return (process.env.INTERNAL_API_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/+$/, '');
  }
  // Browser requests always go through same-origin `/api/v1` so HttpOnly JWT cookie is enforced server-side
  return '/api/v1';
}

export const CUSTOMER_PORTAL_URL = (
  process.env.NEXT_PUBLIC_PORTAL_URL?.trim() ||
  (process.env.NODE_ENV === 'production'
    ? 'https://camdouytinhcm.vn'
    : 'http://localhost:3000')
).replace(/\/+$/, '');

export function resolveCustomerPortalUrl(): string {
  const configured = process.env.NEXT_PUBLIC_PORTAL_URL?.trim();
  if (
    configured &&
    !configured.includes('localhost') &&
    !configured.includes('127.0.0.1')
  ) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port } = window.location;
    if (hostname.startsWith('pos.') && hostname.length > 4) {
      return `${protocol}//${hostname.slice(4)}${port ? `:${port}` : ''}`;
    }
    if (port === '3447') {
      return `${protocol}//${hostname}:3446`;
    }
    if (port === '3001') {
      return `${protocol}//${hostname}:3000`;
    }
  }
  return CUSTOMER_PORTAL_URL;
}

export interface PosApiResult<T> {
  readonly data: T;
  readonly isLiveApi: boolean;
  readonly fetchedAtIso: string;
  readonly statusCode?: number | undefined;
  readonly errorMessage?: string | undefined;
  readonly aborted?: boolean | undefined;
}

function combineWithTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) {
    return timeoutSignal;
  }
  return AbortSignal.any([signal, timeoutSignal]);
}

function buildQuery(params: Readonly<Record<string, string | undefined>>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== 'ALL') {
      search.set(key, value);
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

function unwrapPayload<T>(raw: unknown): T {
  if (
    raw !== null &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    'data' in raw &&
    Object.keys(raw as Record<string, unknown>).length <= 3
  ) {
    const candidate = (raw as { data: unknown }).data;
    if (candidate !== undefined) {
      return candidate as T;
    }
  }
  return raw as T;
}

const DTO_FIELD_LABELS_VI: Readonly<Record<string, string>> = {
  branchId: 'Phòng Giao Dịch',
  customerName: 'Họ và tên khách hàng',
  customerPhone: 'Số điện thoại khách hàng',
  customerCccd: 'Số CCCD khách hàng',
  customerAddress: 'Địa chỉ khách hàng',
  productCode: 'Nhóm tài sản',
  principalVnd: 'Số tiền giải ngân',
  termMonths: 'Kỳ hạn hợp đồng',
  disbursementChannel: 'Kênh giải ngân',
  bankAccountInfo: 'Tài khoản ngân hàng thụ hưởng',
  collateralDescription: 'Tên tài sản cầm cố',
  serialOrChassis: 'Số khung / Serial',
  odoOrCondition: 'Tình trạng / ODO',
  appraisedValueVnd: 'Giá trị thẩm định',
  sealBarcode: 'Mã tem niêm phong',
  vaultBayCode: 'Mã ngăn két sắt',
  amountVnd: 'Số tiền giao dịch',
  paymentChannel: 'Phương thức thanh toán',
  staffNote: 'Ghi chú nghiệp vụ',
  expectedNextDueDateVn: 'Ngày đến hạn đối chiếu',
  custodyState: 'Trạng thái lưu kho',
  staffCode: 'Mã nhân sự',
  password: 'Mật khẩu',
  currentPassword: 'Mật khẩu hiện tại',
  newPassword: 'Mật khẩu mới',
};

function localizeValidationPhrase(rawItem: string): string {
  let msg = rawItem.trim();
  if (!msg) return msg;

  const maxLenMatch = /^([A-Za-z0-9_]+)\s+must be shorter than or equal to\s+(\d+)\s+characters$/i.exec(msg);
  if (maxLenMatch) {
    const label = DTO_FIELD_LABELS_VI[maxLenMatch[1]!] ?? maxLenMatch[1]!;
    return `${label} không được vượt quá ${maxLenMatch[2]} ký tự.`;
  }

  const minLenMatch = /^([A-Za-z0-9_]+)\s+must be longer than or equal to\s+(\d+)\s+characters$/i.exec(msg);
  if (minLenMatch) {
    const label = DTO_FIELD_LABELS_VI[minLenMatch[1]!] ?? minLenMatch[1]!;
    return `${label} phải có ít nhất ${minLenMatch[2]} ký tự.`;
  }

  const notEmptyMatch = /^([A-Za-z0-9_]+)\s+should not be empty$/i.exec(msg);
  if (notEmptyMatch) {
    const label = DTO_FIELD_LABELS_VI[notEmptyMatch[1]!] ?? notEmptyMatch[1]!;
    return `Vui lòng nhập ${label.toLowerCase()}.`;
  }

  const stringMatch = /^([A-Za-z0-9_]+)\s+must be a string$/i.exec(msg);
  if (stringMatch) {
    const label = DTO_FIELD_LABELS_VI[stringMatch[1]!] ?? stringMatch[1]!;
    return `${label} không đúng định dạng văn bản.`;
  }

  for (const [fieldKey, labelVi] of Object.entries(DTO_FIELD_LABELS_VI)) {
    if (msg.startsWith(`${fieldKey} `)) {
      msg = `${labelVi} ${msg.slice(fieldKey.length + 1)}`;
      break;
    }
  }

  // Never leak raw HTML tags if an upstream proxy wrapped an error string
  if (/^\s*<!doctype\s+html/i.test(msg) || /^\s*<html/i.test(msg)) {
    return '';
  }

  return msg;
}

function formatVietnameseHttpStatusError(status: number, defaultMessage: string): string {
  switch (status) {
    case 400:
    case 422:
      return 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra lại các trường thông tin.';
    case 401:
      return 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.';
    case 403:
      return 'Tài khoản hiện tại không đủ thẩm quyền thực hiện thao tác này.';
    case 404:
      return 'Không tìm thấy dữ liệu hoặc tuyến nghiệp vụ yêu cầu.';
    case 408:
    case 504:
      return 'Hệ thống Core API phản hồi quá thời gian chờ (HTTP ' + status + '). Vui lòng kiểm tra danh sách trước khi thử lại.';
    case 409:
      return 'Dữ liệu vừa được cập nhật bởi giao dịch khác. Vui lòng tải lại trước khi thực hiện.';
    case 413:
      return 'Kích thước dữ liệu gửi lên vượt quá giới hạn cho phép.';
    case 429:
      return 'Thao tác quá nhanh. Vui lòng đợi giây lát rồi thử lại.';
    case 502:
    case 503:
      return 'Cổng kết nối Core API đang bảo trì hoặc tạm gián đoạn (HTTP ' + status + '). Vui lòng kiểm tra đường truyền.';
    default:
      if (status >= 500) {
        return `Hệ thống máy chủ gặp sự cố tạm thời (HTTP ${status}). Vui lòng đối chiếu dữ liệu trước khi thử lại.`;
      }
      return defaultMessage;
  }
}

function translatePosNetworkError(err: unknown): string {
  if (
    err instanceof Error &&
    (err.name === 'TimeoutError' || err.name === 'AbortError')
  ) {
    return 'Hệ thống phản hồi quá thời gian chờ. Vui lòng kiểm tra danh sách trước khi thử lại.';
  }
  if (err instanceof TypeError) {
    return 'Mất kết nối mạng nội bộ tới cổng vận hành POS.';
  }
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (lower.includes('timeout') || lower.includes('aborted')) {
      return 'Hệ thống phản hồi quá thời gian chờ. Vui lòng kiểm tra danh sách trước khi thử lại.';
    }
    if (
      lower.includes('failed to fetch') ||
      lower.includes('networkerror') ||
      lower.includes('fetch failed') ||
      lower.includes('load failed')
    ) {
      return 'Mất kết nối mạng nội bộ tới cổng vận hành POS.';
    }
    if (err.message.trim().length > 0 && !/^\s*</.test(err.message)) {
      return err.message;
    }
  }
  return 'Mất kết nối mạng nội bộ tới cổng vận hành POS.';
}

async function extractErrorMessageFromResponse(
  response: Response,
  defaultMessage: string,
): Promise<string> {
  const statusFallback = formatVietnameseHttpStatusError(response.status, defaultMessage);
  const rawText = await response.text().catch(() => '');
  if (!rawText) {
    return statusFallback;
  }
  try {
    const parsed = JSON.parse(rawText) as {
      message?: string | readonly string[];
      error?: string;
    };
    if (Array.isArray(parsed.message) && parsed.message.length > 0) {
      const normalized = parsed.message
        .map((item) => localizeValidationPhrase(String(item)))
        .filter(Boolean);
      if (normalized.length > 0) {
        return normalized.join('; ');
      }
    }
    if (typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
      const localized = localizeValidationPhrase(parsed.message);
      if (localized) {
        return localized;
      }
    }
  } catch {
    // Never display raw HTML/non-JSON proxy error bodies (e.g. nginx/Cloudflare 502/504 pages)
    return statusFallback;
  }
  return statusFallback;
}

/* ============================================================================
 * POS Staff Session Authentication (HttpOnly Cookie Endpoints)
 * ============================================================================ */

export interface PosClientLoginResult {
  readonly staff: AuthenticatedStaffProfileDto;
  readonly expiresAtIso: string;
  readonly mustChangePassword?: boolean | undefined;
}

export async function loginPosStaff(
  credentials: StaffLoginRequestDto,
): Promise<PosClientLoginResult> {
  let response: Response;
  try {
    response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': POS_REQUESTED_WITH_HEADER,
      },
      body: JSON.stringify(credentials),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    throw new PosApiError(translatePosNetworkError(err), { isAmbiguousFailure: true });
  }

  if (!response.ok) {
    const message = await extractErrorMessageFromResponse(
      response,
      'Mã nhân viên hoặc mật khẩu không chính xác.',
    );
    throw new PosApiError(message, {
      statusCode: response.status,
      isAmbiguousFailure: response.status >= 500,
    });
  }

  return (await response.json()) as PosClientLoginResult;
}

export async function logoutPosStaff(): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': POS_REQUESTED_WITH_HEADER,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
  } catch {
    throw new PosApiError(
      'Đăng xuất chưa thành công do gián đoạn kết nối mạng — vui lòng thử lại.',
      { isAmbiguousFailure: true },
    );
  }

  if (!response.ok) {
    const message = await extractErrorMessageFromResponse(
      response,
      'Đăng xuất chưa thành công — vui lòng thử lại.',
    );
    throw new PosApiError(message, { statusCode: response.status });
  }
}

export type PosSessionHeartbeatResult =
  | {
      readonly status: 'authenticated';
      readonly staff: AuthenticatedStaffProfileDto;
      readonly liveVerified: boolean;
    }
  | { readonly status: 'unauthorized' }
  | { readonly status: 'unreachable' };

export async function fetchAuthenticatedPosStaffStatus(
  signal?: AbortSignal,
): Promise<PosSessionHeartbeatResult> {
  try {
    const response = await fetch('/api/auth/me', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: combineWithTimeout(signal, 6_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { status: 'unauthorized' };
    }
    if (!response.ok) {
      return { status: 'unreachable' };
    }
    const payload = (await response.json()) as {
      staff?: AuthenticatedStaffProfileDto;
      liveVerified?: boolean;
    };
    if (!payload.staff) {
      return { status: 'unauthorized' };
    }
    return {
      status: 'authenticated',
      staff: payload.staff,
      liveVerified: payload.liveVerified !== false,
    };
  } catch {
    return { status: 'unreachable' };
  }
}

export async function fetchAuthenticatedPosStaff(): Promise<AuthenticatedStaffProfileDto | null> {
  const status = await fetchAuthenticatedPosStaffStatus();
  return status.status === 'authenticated' ? status.staff : null;
}

export async function changePosStaffPassword(payload: {
  readonly currentPassword: string;
  readonly newPassword: string;
}): Promise<{ readonly ok: boolean; readonly message: string }> {
  return mutateJson<{ readonly ok: boolean; readonly message: string }>(
    '/auth/change-password',
    'POST',
    payload,
    undefined,
    { suppressUnauthorizedRedirect: true },
  );
}

export async function logoutAllPosStaffSessions(): Promise<{
  readonly ok: boolean;
  readonly message: string;
}> {
  return mutateJson<{ readonly ok: boolean; readonly message: string }>(
    '/auth/logout-all',
    'POST',
    {},
    undefined,
    { suppressUnauthorizedRedirect: true },
  );
}

async function getPosJson<T>(
  path: string,
  emptyValue: T,
  signal?: AbortSignal,
): Promise<PosApiResult<T>> {
  try {
    const response = await fetch(`${resolvePosApiBaseUrl()}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: combineWithTimeout(signal, 8_000),
    });

    if (response.status === 401) {
      notifyUnauthorized();
      // Do NOT report isLiveApi: false on 401 so the offline banner never flashes during session redirect
      return {
        data: emptyValue,
        isLiveApi: true,
        statusCode: 401,
        fetchedAtIso: new Date().toISOString(),
        errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      };
    }

    if (response.status === 403) {
      const detail = await extractErrorMessageFromResponse(
        response,
        'Tài khoản hiện tại không đủ thẩm quyền truy cập chức năng này.',
      );
      return {
        data: emptyValue,
        isLiveApi: true,
        statusCode: 403,
        fetchedAtIso: new Date().toISOString(),
        errorMessage: detail,
      };
    }

    if (!response.ok) {
      const detail = await extractErrorMessageFromResponse(
        response,
        `Hệ thống Core API trả mã lỗi HTTP ${response.status}.`,
      );
      return {
        data: emptyValue,
        isLiveApi: response.status < 500 && response.status !== 408,
        statusCode: response.status,
        fetchedAtIso: new Date().toISOString(),
        errorMessage: detail,
      };
    }

    const raw: unknown = await response.json();
    return {
      data: unwrapPayload<T>(raw),
      isLiveApi: true,
      statusCode: response.status,
      fetchedAtIso: new Date().toISOString(),
    };
  } catch (err) {
    if (signal?.aborted) {
      return {
        data: emptyValue,
        isLiveApi: true,
        aborted: true,
        fetchedAtIso: new Date().toISOString(),
      };
    }
    return {
      data: emptyValue,
      isLiveApi: false,
      fetchedAtIso: new Date().toISOString(),
      errorMessage: translatePosNetworkError(err),
    };
  }
}

async function mutateJson<TResponse>(
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
  extraHeaders?: Readonly<Record<string, string>>,
  options?: { readonly suppressUnauthorizedRedirect?: boolean | undefined },
): Promise<TResponse> {
  let response: Response;
  try {
    response = await fetch(`${resolvePosApiBaseUrl()}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': POS_REQUESTED_WITH_HEADER,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new PosApiError(translatePosNetworkError(err), { isAmbiguousFailure: true });
  }

  if (response.status === 401 && !options?.suppressUnauthorizedRedirect) {
    notifyUnauthorized();
  }

  if (!response.ok) {
    const errorDetail = await extractErrorMessageFromResponse(
      response,
      `Giao dịch không thành công (HTTP ${response.status}).`,
    );
    const isAmbiguousFailure = response.status >= 500 || response.status === 408;
    throw new PosApiError(errorDetail, {
      statusCode: response.status,
      isAmbiguousFailure,
    });
  }

  const raw: unknown = await response.json();
  return unwrapPayload<TResponse>(raw);
}

/* ============================================================================
 * Queries (GET — Fail-Closed Empty State on Runtime Errors, Zero Fake PII)
 * ============================================================================ */

export async function fetchPosBranches(
  signal?: AbortSignal,
): Promise<PosApiResult<readonly BranchLocationDto[]>> {
  return getPosJson<readonly BranchLocationDto[]>('/branches', [], signal);
}

export async function fetchPosDashboard(
  branchId?: string,
  signal?: AbortSignal,
): Promise<PosApiResult<PosDashboardSummaryDto | null>> {
  return getPosJson<PosDashboardSummaryDto | null>(
    `/pos/dashboard${buildQuery({ branchId })}`,
    null,
    signal,
  );
}

export async function fetchPosLeads(
  params?: {
    branchId?: string | undefined;
    status?: string | undefined;
  },
  signal?: AbortSignal,
): Promise<PosApiResult<readonly LeadRecordDto[]>> {
  return getPosJson<readonly LeadRecordDto[]>(
    `/leads${buildQuery({ branchId: params?.branchId, status: params?.status })}`,
    [],
    signal,
  );
}

export async function fetchPosLeadById(leadId: string): Promise<LeadRecordDto | null> {
  try {
    const response = await fetch(`${resolvePosApiBaseUrl()}/leads/${encodeURIComponent(leadId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(6_000),
    });
    if (response.status === 401) {
      notifyUnauthorized();
      return null;
    }
    if (!response.ok) {
      return null;
    }
    const raw: unknown = await response.json();
    return unwrapPayload<LeadRecordDto>(raw);
  } catch {
    return null;
  }
}

export async function fetchPosContracts(
  params?: {
    branchId?: string | undefined;
    status?: string | undefined;
    q?: string | undefined;
  },
  signal?: AbortSignal,
): Promise<PosApiResult<readonly PawnContractDetailDto[]>> {
  return getPosJson<readonly PawnContractDetailDto[]>(
    `/pos/contracts${buildQuery({
      branchId: params?.branchId,
      status: params?.status,
      q: params?.q,
    })}`,
    [],
    signal,
  );
}

export async function fetchPosContractById(
  contractIdOrCode: string,
  signal?: AbortSignal,
): Promise<PosApiResult<PawnContractDetailDto | null>> {
  return getPosJson<PawnContractDetailDto | null>(
    `/pos/contracts/${encodeURIComponent(contractIdOrCode)}`,
    null,
    signal,
  );
}

export async function fetchPosLedger(
  params?: {
    branchId?: string | undefined;
    contractCode?: string | undefined;
  },
  signal?: AbortSignal,
): Promise<PosApiResult<readonly LedgerEntryDto[]>> {
  return getPosJson<readonly LedgerEntryDto[]>(
    `/pos/ledger${buildQuery({
      branchId: params?.branchId,
      contractCode: params?.contractCode,
    })}`,
    [],
    signal,
  );
}

export async function fetchPosAnttDk13(
  branchId?: string,
  signal?: AbortSignal,
): Promise<PosApiResult<readonly AnttDk13RowDto[]>> {
  return getPosJson<readonly AnttDk13RowDto[]>(
    `/pos/antt-dk13${buildQuery({ branchId })}`,
    [],
    signal,
  );
}

/* ============================================================================
 * Mutations (Live Counter & HQ ERP Operations)
 * ============================================================================ */

export async function claimOnlineLead(
  leadId: string,
  payload: ClaimLeadRequestDto,
): Promise<LeadRecordDto> {
  return mutateJson<LeadRecordDto>(
    `/leads/${encodeURIComponent(leadId)}/claim`,
    'PATCH',
    payload,
  );
}

export async function createPosPawnContract(
  payload: CreatePawnContractRequestDto,
): Promise<PawnContractDetailDto> {
  const providedKey = payload.idempotencyKey?.trim();
  const idempotencyKey =
    providedKey && providedKey.length > 0
      ? providedKey
      : `IDEMP-446-${crypto.randomUUID()}`;

  return mutateJson<PawnContractDetailDto>(
    '/pos/contracts',
    'POST',
    { ...payload, idempotencyKey },
    {
      'Idempotency-Key': idempotencyKey,
      'X-Idempotency-Key': idempotencyKey,
    },
  );
}

export const createPosContract = createPosPawnContract;

export async function settleCounterContract(
  contractIdOrCode: string,
  payload: CounterSettlementRequestDto,
): Promise<PawnContractDetailDto> {
  const idempotencyKey = payload.idempotencyKey?.trim();
  const idempHeaders =
    idempotencyKey && idempotencyKey.length > 0
      ? {
          'Idempotency-Key': idempotencyKey,
          'X-Idempotency-Key': idempotencyKey,
        }
      : undefined;

  return mutateJson<PawnContractDetailDto>(
    `/pos/contracts/${encodeURIComponent(contractIdOrCode)}/settle`,
    'POST',
    payload,
    idempHeaders,
  );
}

export async function updateContractVaultCustody(
  contractIdOrCode: string,
  payload: UpdateVaultCustodyRequestDto,
): Promise<PawnContractDetailDto> {
  return mutateJson<PawnContractDetailDto>(
    `/pos/contracts/${encodeURIComponent(contractIdOrCode)}/custody`,
    'PATCH',
    payload,
  );
}

export async function simulateVietQrReconciliation(
  payload: SimulateVietQrSettlementRequestDto,
): Promise<SimulateVietQrSettlementResponseDto> {
  return mutateJson<SimulateVietQrSettlementResponseDto>(
    '/pos/vietqr/simulate',
    'POST',
    payload,
  );
}
