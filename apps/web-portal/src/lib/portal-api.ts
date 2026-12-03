import {
  BRAND_446,
  type BranchCityCode,
  type BranchLocationDto,
  type CalculateQuoteRequestDto,
  type CalculateQuoteResponseDto,
  type ContractLookupRequestDto,
  type CreateLeadRequestDto,
  type CustomerContractLookupDto,
  type LeadRecordDto,
  type LiquidationItemDto,
  type ReserveLiquidationRequestDto,
  type ValuationBrandCode,
  type ValuationModelItemDto,
} from '@webcamdo/contracts';
import {
  FALLBACK_BRANCHES,
  FALLBACK_VALUATION_MODELS,
  computeDeterministicQuote,
} from './portal-seed-data';

export function resolvePortalApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return (process.env.INTERNAL_API_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/+$/, '');
  }
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (
    configured &&
    !configured.includes('localhost') &&
    !configured.includes('127.0.0.1')
  ) {
    return configured.replace(/\/+$/, '');
  }
  return '/api/v1';
}

export const PORTAL_API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000/api/v1';

export class PortalApiError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'PortalApiError';
    this.statusCode = statusCode;
  }
}

async function requestApi<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = typeof window === 'undefined' ? 2000 : 12_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${resolvePortalApiBaseUrl()}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      let message = `Yêu cầu không thành công (${response.status})`;
      try {
        const errBody = (await response.json()) as {
          readonly message?: string | readonly string[];
        };
        if (Array.isArray(errBody.message)) {
          message = errBody.message.join(', ');
        } else if (typeof errBody.message === 'string' && errBody.message.trim().length > 0) {
          message = errBody.message;
        }
      } catch {
        // Keep default status message
      }
      throw new PortalApiError(message, response.status);
    }

    const raw = (await response.json()) as T | { readonly data: T };
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'data' in raw &&
      !('id' in raw) &&
      !('contractCode' in raw) &&
      !('principalVnd' in raw) &&
      !('settled' in raw)
    ) {
      return (raw as { readonly data: T }).data;
    }
    return raw as T;
  } catch (err) {
    if (err instanceof PortalApiError) {
      throw err;
    }
    throw new PortalApiError(
      `Hệ thống đang tạm gián đoạn kết nối. Quý khách vui lòng thử lại hoặc liên hệ Hotline ${BRAND_446.hotlinePrimary}.`,
      503,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function getPortalBranches(
  city?: BranchCityCode,
): Promise<readonly BranchLocationDto[]> {
  try {
    const query = city ? `?city=${encodeURIComponent(city)}` : '';
    const branches = await requestApi<BranchLocationDto[]>(`/branches${query}`);
    if (Array.isArray(branches) && branches.length > 0) {
      return branches;
    }
  } catch {
    // Graceful SSR static-build fallback when :4000 is not yet running during `next build`
  }

  return city
    ? FALLBACK_BRANCHES.filter((branch) => branch.cityCode === city)
    : FALLBACK_BRANCHES;
}

export async function getPortalValuationModels(
  brand?: ValuationBrandCode,
): Promise<readonly ValuationModelItemDto[]> {
  try {
    const query = brand ? `?brand=${encodeURIComponent(brand)}` : '';
    const models = await requestApi<ValuationModelItemDto[]>(
      `/catalog/valuation-models${query}`,
    );
    if (Array.isArray(models) && models.length > 0) {
      return models;
    }
  } catch {
    // Graceful SSR static-build fallback when :4000 is not yet running during `next build`
  }

  return brand
    ? FALLBACK_VALUATION_MODELS.filter((m) => m.brand === brand)
    : FALLBACK_VALUATION_MODELS;
}

export async function postCalculateQuote(
  payload: CalculateQuoteRequestDto,
): Promise<CalculateQuoteResponseDto> {
  try {
    return await requestApi<CalculateQuoteResponseDto>('/catalog/calculate-quote', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (error instanceof PortalApiError && error.statusCode >= 400 && error.statusCode < 500) {
      throw error;
    }
    return computeDeterministicQuote(payload);
  }
}

export async function postCreateLead(
  payload: CreateLeadRequestDto,
  idempotencyKey?: string,
): Promise<LeadRecordDto> {
  // Never fabricate fake ticket codes when backend is unreachable
  return requestApi<LeadRecordDto>('/leads', {
    method: 'POST',
    ...(idempotencyKey ? { headers: { 'X-Idempotency-Key': idempotencyKey } } : {}),
    body: JSON.stringify(payload),
  });
}

export interface PortalLiquidationCatalogResult {
  readonly items: readonly LiquidationItemDto[];
  readonly isOffline: boolean;
}

export async function getPortalLiquidationCatalog(): Promise<PortalLiquidationCatalogResult> {
  try {
    const items = await requestApi<LiquidationItemDto[]>('/liquidation');
    if (Array.isArray(items)) {
      return { items, isOffline: false };
    }
    return { items: [], isOffline: false };
  } catch {
    // Never fabricate fake reservable SKUs when Core API is unreachable at runtime SSR
    return { items: [], isOffline: true };
  }
}

export async function getPortalLiquidationItems(): Promise<readonly LiquidationItemDto[]> {
  try {
    const items = await requestApi<LiquidationItemDto[]>('/liquidation');
    if (Array.isArray(items)) {
      return items;
    }
    return [];
  } catch {
    if (typeof window !== 'undefined') {
      throw new PortalApiError(
        `Không thể tải danh mục hàng thanh lý lúc này. Quý khách vui lòng thử lại sau giây lát hoặc gọi ${BRAND_446.hotlinePrimary}.`,
        503,
      );
    }
    return [];
  }
}

export async function postReserveLiquidation(
  id: string,
  payload: ReserveLiquidationRequestDto,
): Promise<LiquidationItemDto> {
  // Never fabricate fake 15-minute reservation holds when backend is unreachable
  return requestApi<LiquidationItemDto>(
    `/liquidation/${encodeURIComponent(id)}/reserve`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function postContractLookup(
  payload: ContractLookupRequestDto,
): Promise<CustomerContractLookupDto> {
  const normalizedCode = payload.contractCode.trim().toUpperCase();
  const normalizedLast4 = payload.phoneLast4.trim();

  // Never serve stale/fake contract balances when backend is unreachable
  return requestApi<CustomerContractLookupDto>('/portal/contracts/lookup', {
    method: 'POST',
    body: JSON.stringify({
      contractCode: normalizedCode,
      phoneLast4: normalizedLast4,
    }),
  });
}
