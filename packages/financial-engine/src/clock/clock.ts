export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh' as const;
const MS_PER_DAY = 86_400_000;

/**
 * Local calendar date in Asia/Ho_Chi_Minh (YYYY-MM-DD).
 * All pawnshop interest accrual, grace period, and cash-drawer EOD cut-offs run against local date.
 */
export type VnLocalDate = `${number}-${number}-${number}`;

export interface ClockProvider {
  now(): Date;
  todayVn(): VnLocalDate;
}

export function toVnLocalDate(instant: Date): VnLocalDate {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(instant) as VnLocalDate;
}

/**
 * Exact calendar-day difference (endDate - startDate) immune to DST or host OS timezone.
 */
export function diffCalendarDays(startDate: VnLocalDate, endDate: VnLocalDate): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startUtc = Date.UTC(sy!, sm! - 1, sd!);
  const endUtc = Date.UTC(ey!, em! - 1, ed!);
  return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

/**
 * Adds integer calendar days to a YYYY-MM-DD local date in UTC calendar arithmetic.
 */
export function addCalendarDays(dateVn: VnLocalDate, deltaDays: number): VnLocalDate {
  const [y, m, d] = dateVn.split('-').map(Number);
  const utc = Date.UTC(y!, m! - 1, d! + deltaDays);
  const dt = new Date(utc);
  const yyyy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}` as VnLocalDate;
}

export class SystemClock implements ClockProvider {
  public now(): Date {
    return new Date();
  }

  public todayVn(): VnLocalDate {
    return toVnLocalDate(this.now());
  }
}

/**
 * Deterministic clock for QA time-travel tests (grace periods, leap years, overdue liquidation).
 */
export class FixedClock implements ClockProvider {
  private currentInstant: Date;

  public constructor(isoInstant: string | Date) {
    this.currentInstant = typeof isoInstant === 'string' ? new Date(isoInstant) : new Date(isoInstant.getTime());
  }

  public now(): Date {
    return new Date(this.currentInstant.getTime());
  }

  public todayVn(): VnLocalDate {
    return toVnLocalDate(this.currentInstant);
  }

  public advanceDays(days: number): void {
    this.currentInstant = new Date(this.currentInstant.getTime() + days * MS_PER_DAY);
  }
}
