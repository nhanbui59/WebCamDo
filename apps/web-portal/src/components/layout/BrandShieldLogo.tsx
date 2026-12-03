interface BrandShieldLogoProps {
  readonly compact?: boolean | undefined;
}

/**
 * Pure typographic wordmark for Cầm Đồ Thảo Ty (no icon/shield logo per owner request).
 * Colors flow through --logo-* custom properties so both light header and dark footer work seamlessly.
 */
export function BrandShieldLogo({ compact = false }: BrandShieldLogoProps) {
  return (
    <span className="inline-flex min-w-0 shrink-0 flex-col select-none">
      <span className="text-[17px] min-[390px]:text-[19px] sm:text-[21px] font-extrabold leading-[1.2] tracking-tight text-[var(--logo-ink,var(--bank-navy))] whitespace-nowrap">
        CẦM ĐỒ{' '}
        <span className="text-[var(--logo-accent,#C2342B)]">THẢO TY</span>
      </span>
      <span
        className={`mt-0.5 text-sm font-medium leading-snug text-[var(--logo-sub,#475467)] ${
          compact ? 'hidden sm:block whitespace-nowrap' : 'block'
        }`}
      >
        446 Bà Hạt, Diên Hồng, Hồ Chí Minh
      </span>
    </span>
  );
}
