import type { Metadata } from 'next';
import { BRAND_446 } from '@webcamdo/contracts';
import { VietQrContractPortal } from '@/components/portal/VietQrContractPortal';

const PAGE_TITLE = 'Tra Cứu Hợp Đồng & Dư Nợ Cầm Cố';
const PAGE_DESC = `Tra cứu hợp đồng và dư nợ cầm cố bảo mật 2 lớp bằng Mã hợp đồng cùng 4 số cuối số điện thoại đăng ký. Tách bạch dư nợ gốc, lãi kỳ này và tổng tất toán chuộc tài sản. Hỗ trợ: ${BRAND_446.hotlinePrimary}.`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESC,
  alternates: {
    canonical: '/tra-cuu',
  },
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    url: '/tra-cuu',
    siteName: BRAND_446.brandName,
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: [
      {
        url: '/images/vault-seal.jpg',
        width: 1040,
        height: 780,
        alt: `Tra cứu hợp đồng và dư nợ cầm cố bảo mật 2 lớp tại ${BRAND_446.brandName}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PAGE_TITLE} | ${BRAND_446.brandName}`,
    description: PAGE_DESC,
    images: ['/images/vault-seal.jpg'],
  },
};

export default function ContractLookupPage() {
  return <VietQrContractPortal />;
}
