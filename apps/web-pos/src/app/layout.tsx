import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';
import { BRAND_446 } from '@webcamdo/contracts';
import { PosSessionProvider } from '@/components/pos-session-context';
import { PosOperationalShell } from '@/components/pos-shell';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `${BRAND_446.brandName} POS & ERP — Hệ Thống Quầy PGD & Kế Toán Hội Sở`,
  description: `Hệ thống vận hành nội bộ ${BRAND_446.legalEntity}: Xử lý Lead SLA 3 phút, lập hợp đồng <10 phút, két sắt niêm phong #SEAL-446, sổ cái kép VietQR & sổ ANTT ĐK13.`,
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#F5F7FB',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
};

export default function PosRootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="antialiased selection:bg-[#0F3D91] selection:text-white">
        <PosSessionProvider>
          <PosOperationalShell>{children}</PosOperationalShell>
        </PosSessionProvider>
      </body>
    </html>
  );
}
