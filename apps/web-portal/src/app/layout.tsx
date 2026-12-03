import type { Metadata, Viewport } from 'next';
import type { ReactNode, CSSProperties } from 'react';
import { Be_Vietnam_Pro } from 'next/font/google';
import { BRAND_446 } from '@webcamdo/contracts';
import { PORTAL_CSS_VARS } from '@webcamdo/ui/portal';
import { PortalHeader } from '@/components/layout/PortalHeader';
import { PortalFooter } from '@/components/layout/PortalFooter';
import { FloatingConversionDock } from '@/components/layout/FloatingConversionDock';
import { QuickLoanModal } from '@/components/layout/QuickLoanModal';
import { AdTrackingScripts } from '@/components/analytics/AdTrackingScripts';
import { resolveAdTrackingConfig } from '@/lib/ad-tracking-config';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://camdouytinhcm.vn').replace(/\/+$/, '');
const DEFAULT_TITLE = `${BRAND_446.brandName} • Cầm Xe Máy, Ô Tô, Điện Thoại Uy Tín | ${BRAND_446.hotlinePrimary}`;
const DEFAULT_DESC = `${BRAND_446.brandName} (${BRAND_446.headquartersAddress}) — Nhận cầm Xe máy (hỗ trợ cả xe đang trả góp ngân hàng, thiếu giấy tờ), Ô tô, Điện thoại, Laptop, Máy ảnh định giá tới 85%. Hỗ trợ thẩm định tận nơi các quận TP.HCM, gọi lại sau 3 phút, giải ngân 15 phút. Hotline/Zalo: ${BRAND_446.hotlinePrimary}.`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${BRAND_446.brandName}`,
  },
  description: DEFAULT_DESC,
  keywords: [
    'cầm đồ thảo ty',
    'cầm đồ 446 bà hạt',
    'cầm đồ diên hồng hcm',
    'cầm đồ uy tín hcm',
    'cầm đồ uy tín tphcm',
    'cầm đồ tận nơi tphcm',
    'cầm xe máy tphcm',
    'cầm xe đang trả góp ngân hàng',
    'cầm xe máy trả góp tphcm',
    'cầm xe máy thiếu giấy tờ',
    'cầm cavet xe máy tphcm',
    'cầm ô tô tphcm',
    'cầm điện thoại iPhone tphcm',
    'cầm laptop macbook tphcm',
    'cầm máy ảnh tphcm',
    'camdouytinhcm.vn',
  ],
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: SITE_URL,
    siteName: BRAND_446.brandName,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    images: [
      {
        url: '/images/hero-advisor.jpg',
        width: 1280,
        height: 760,
        alt: `${BRAND_446.brandName} — Định giá tới 85%, hẹn gặp tận nơi kín đáo`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    images: ['/images/hero-advisor.jpg'],
  },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FinancialService',
  name: BRAND_446.brandName,
  legalName: BRAND_446.legalEntity,
  url: SITE_URL,
  image: `${SITE_URL}/images/hero-advisor.jpg`,
  telephone: `+84${BRAND_446.hotlinePrimary.replace(/\D/g, '').replace(/^0/, '')}`,
  areaServed: [
    { '@type': 'City', name: 'Thành phố Hồ Chí Minh' },
  ],
  address: {
    '@type': 'PostalAddress',
    streetAddress: '446 Bà Hạt, Diên Hồng',
    addressLocality: 'Hồ Chí Minh',
    addressRegion: 'TP. Hồ Chí Minh',
    addressCountry: 'VN',
  },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ],
      opens: '08:00',
      closes: '21:00',
    },
  ],
  priceRange: '₫₫',
  description: DEFAULT_DESC,
  sameAs: [BRAND_446.zaloUrl],
};

export default function PortalRootLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  const adTrackingConfig = resolveAdTrackingConfig();

  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={beVietnamPro.variable}
      style={{ colorScheme: 'light' }}
    >
      <body
        style={PORTAL_CSS_VARS as CSSProperties}
        className="min-h-screen flex flex-col text-[#111827] text-[16px] leading-[1.55] antialiased selection:bg-[#111827] selection:text-[#FFE082]"
      >
        <script
          dangerouslySetInnerHTML={{
            __html: "document.documentElement.classList.add('js-ready');",
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <AdTrackingScripts config={adTrackingConfig} />
        <PortalHeader />
        <div className="flex-1">{children}</div>
        <PortalFooter />
        <FloatingConversionDock />
        <QuickLoanModal />
      </body>
    </html>
  );
}
