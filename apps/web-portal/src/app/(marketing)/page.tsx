import { ArrowRight, ChevronDown, ChevronRight } from 'lucide-react';
import { BRAND_446 } from '@webcamdo/contracts';
import {
  getPortalBranches,
  getPortalLiquidationCatalog,
  getPortalValuationModels,
} from '@/lib/portal-api';
import { HeroCampaignSlider } from '@/components/portal/HeroCampaignSlider';
import { AssetCategoryAndFeaturedTabs } from '@/components/portal/AssetCategoryAndFeaturedTabs';
import { ValuationStudioSection } from '@/components/portal/ValuationStudioSection';
import { TamperSealShowcase } from '@/components/portal/TamperSealShowcase';
import { LiquidationShowcase } from '@/components/portal/LiquidationShowcase';
import { TrustStoriesPressAndBranches } from '@/components/portal/TrustStoriesPressAndBranches';
import { ScrollReveal } from '@/components/ui/ScrollReveal';

const PROCESS_STEPS = [
  {
    num: '01',
    title: 'Đăng ký số điện thoại',
    description:
      'Quý khách chọn Xe máy (kể cả xe đang trả góp ngân hàng hoặc thiếu giấy tờ), Ô tô, Điện thoại, Laptop hoặc Máy ảnh và nhập SĐT.',
    milestone: 'Thao tác 30 giây',
  },
  {
    num: '02',
    title: 'Tư vấn & chốt lịch hẹn',
    description:
      'Chuyên viên gọi điện hoặc nhắn Zalo báo hạn mức minh bạch sau 3 phút và hẹn điểm gặp thuận tiện.',
    milestone: 'Liên hệ sau 3 phút',
  },
  {
    num: '03',
    title: 'Hẹn gặp & nhận giải ngân',
    description:
      'Thẩm định trực tiếp lịch sự, kín đáo; Quý khách trực tiếp ký lên tem vỡ và nhận giải ngân trong 15 phút.',
    milestone: 'Niêm phong tem vỡ ký tươi',
  },
  {
    num: '04',
    title: 'Tất toán linh hoạt',
    description:
      'Quý khách tra cứu dư nợ trực tuyến bảo mật 2 lớp, đóng lãi gia hạn hàng tháng hoặc tất toán nhận lại tài sản bất cứ lúc nào.',
    milestone: 'Chuộc sớm 0 ₫ phí phạt',
  },
] as const;

// Số liệu theo chính sách cầm xe máy hiện hành (financial-engine):
// lãi 1,50%/30 ngày + thẩm định 1,50% + bảo quản 0,50% => 350.000 đ / 30 ngày cho khoản 10.000.000 đ.
const RATE_BREAKDOWN_ROWS = [
  {
    label: 'Lãi trong hạn (Điều 468 BLDS)',
    account: 'TK 5151',
    rate: '1,50%/30 ngày',
    amount: '150.000 đ',
  },
  {
    label: 'Phí thẩm định tài sản',
    account: 'TK 5113',
    rate: '1,50%/30 ngày',
    amount: '150.000 đ',
  },
  {
    label: 'Phí bảo quản kho két & PCCC',
    account: 'TK 5114',
    rate: '0,50%/30 ngày',
    amount: '50.000 đ',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Khách hàng đủ 18 tuổi cần chuẩn bị gì khi giao dịch?',
    a: 'Khi ký hợp đồng cầm cố tại phòng giao dịch, Quý khách từ đủ 18 tuổi mang theo CCCD gắn chip chính chủ và giấy tờ tài sản liên quan. Trước khi đến, Quý khách chỉ cần để lại số điện thoại để chuyên viên tư vấn hồ sơ rõ ràng và hẹn lịch giải ngân trong 15 phút.',
  },
  {
    q: 'Xe máy đang trả góp ngân hàng hoặc xe thiếu giấy tờ có hỗ trợ cầm không?',
    a: `Dạ có hỗ trợ. ${BRAND_446.brandName} nhận thẩm định các dòng xe máy, bao gồm cả trường hợp xe đang trả góp ngân hàng / công ty tài chính hoặc xe thiếu giấy tờ. Quý khách vui lòng để lại số điện thoại hoặc liên hệ Hotline ${BRAND_446.hotlinePrimary} để chuyên viên tư vấn tận tâm và bảo mật.`,
  },
  {
    q: 'Nếu tem niêm phong có dấu hiệu bong rách thì xử lý thế nào?',
    a: `Mỗi tem vỡ đều có mã vạch định danh riêng và chữ ký tươi của chính Quý khách ngay khi bàn giao. Nếu tem có dấu hiệu bất thường, Quý khách vui lòng gọi ngay ${BRAND_446.hotlinePrimary} để đối chiếu niêm phong. Hệ thống cam kết bằng văn bản đền bù 150% giá trị nếu niêm phong bị tác động trong thời gian lưu giữ.`,
  },
  {
    q: 'Trường hợp đóng lãi trễ hạn thì được hỗ trợ ra sao?',
    a: 'Khoản quá hạn sẽ áp dụng mức phí quá hạn theo đúng Điều 468 Bộ luật Dân sự và hiển thị tách bạch trên phiếu đóng lãi VietQR của Quý khách. Lãi trong hạn vẫn giữ 1,5%/tháng (18,25%/năm). Nếu cần hỗ trợ gia hạn kỳ đóng lãi, Quý khách vui lòng liên hệ Hotline trước ngày đến hạn để được phục vụ chu đáo.',
  },
  {
    q: 'Khi nào tài sản mới chuyển sang danh mục thanh lý?',
    a: 'Tài sản chỉ chuyển sang xử lý thanh lý khi hợp đồng đã quá thời hạn thỏa thuận mà Quý khách không gia hạn và không tất toán. Khi Quý khách đóng lãi đúng kỳ, tài sản luôn được khóa niêm phong bảo quản an toàn.',
  },
  {
    q: 'Tất toán hợp đồng trước hạn có phát sinh phí phạt không?',
    a: 'Hoàn toàn 0 đ phí phạt. Quý khách được miễn phí trả gốc trước hạn và chủ động tất toán nhận lại tài sản bất cứ lúc nào theo hợp đồng.',
  },
] as const;

export default async function MarketingHomePage() {
  const [branches, valuationModels, liquidationCatalog] = await Promise.all([
    getPortalBranches(),
    getPortalValuationModels(),
    getPortalLiquidationCatalog(),
  ]);

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {/* Zone 1: Hero chiến dịch */}
      <HeroCampaignSlider branchCount={branches.length} />

      {/* Zone 2: Lưới 6 sản phẩm cầm cố — định giá tới 85%, mức vay đồng nhất */}
      <AssetCategoryAndFeaturedTabs />

      {/* Zone 3: Quy trình cầm đồ 4 bước */}
      <ScrollReveal>
        <section
          aria-labelledby="quy-trinh-446-heading"
          className="bg-[var(--cd-cream)] pb-16 sm:pb-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl pt-12 text-center sm:pt-14">
              <p className="bank-kicker-gold justify-center">Quy trình chuẩn ngân hàng</p>
              <h2
                id="quy-trinh-446-heading"
                className="mt-3 text-[24px] font-extrabold leading-[1.25] tracking-[-0.015em] text-[#111827] sm:text-[28px]"
              >
                Quy trình cầm đồ 4 bước
              </h2>
              <p className="mt-2 text-[16px] font-medium leading-relaxed text-[#2D3748]">
                Giải pháp tài chính ngắn hạn minh bạch, giải ngân gọn trong 15 phút
              </p>
            </div>

            <ScrollReveal stagger className="relative mt-10 sm:mt-12">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-[23px] hidden h-px lg:block lg:bg-[linear-gradient(90deg,transparent,var(--bank-line-strong)_7%,var(--bank-line-strong)_93%,transparent)]"
              />

              <ol className="relative grid grid-cols-1 gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
                {PROCESS_STEPS.map((step, idx) => (
                  <li key={step.num} className="bank-card bank-card-lift relative flex h-full items-start gap-4 p-4 sm:p-5">
                    {idx < PROCESS_STEPS.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-[21px] top-1/2 z-10 hidden -translate-y-1/2 text-[#8B5E00] lg:block"
                      >
                        <ChevronRight className="h-[22px] w-[22px]" strokeWidth={2.75} />
                      </span>
                    )}

                    <div className="relative shrink-0">
                      <span className="flex h-[48px] w-[48px] items-center justify-center rounded-full border-2 border-[#D4A843] bg-[#141413] text-[16px] font-extrabold tabular-nums text-[#FFE082] shadow-[0_4px_12px_rgba(20,20,19,0.22)]">
                        {step.num}
                      </span>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col h-full pt-0.5">
                      <h3 className="text-[16px] font-extrabold leading-snug text-[#111827]">
                        {step.title}
                      </h3>
                      <p className="mt-1.5 text-[14px] font-medium leading-[1.55] text-[#2D3748]">
                        {step.description}
                      </p>
                      <p className="mt-auto pt-3">
                        <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#D4A843]/45 bg-[#FEF3C7] px-2.5 py-0.5 text-sm font-extrabold text-[#78350F] tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                          {step.milestone}
                        </span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </ScrollReveal>
          </div>
        </section>
      </ScrollReveal>

      {/* Zone 4: Minh bạch lãi suất — ví dụ 10 triệu -> 350.000 đ/30 ngày, 12 kỳ = 14.200.000 đ */}
      <ScrollReveal>
        <section
          aria-labelledby="minh-bach-lai-suat-heading"
          className="border-y border-[var(--bank-line)] bg-[var(--bank-canvas)] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-5">
                <p className="bank-kicker-gold">Minh bạch lãi suất &amp; phí</p>
                <h2
                  id="minh-bach-lai-suat-heading"
                  className="mt-3 text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]"
                >
                  Biết rõ từng đồng lãi và phí trước khi ký hợp đồng
                </h2>
                <p className="mt-2.5 text-[16px] leading-relaxed text-[#4F566B]">
                  Mọi khoản lãi, phí thẩm định và phí bảo quản đều niêm yết tách
                  bạch trên hợp đồng theo từng kỳ 30 ngày.
                </p>

                <div className="mt-8 flex flex-wrap items-end gap-x-4 gap-y-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-snug text-[#4F566B]">
                      Ví dụ gói cầm xe máy
                    </p>
                    <p className="mt-1 text-[20px] font-bold leading-tight text-[var(--bank-navy-ink)] tabular-nums sm:text-[22px]">
                      Vay 10.000.000 đ
                    </p>
                  </div>
                  <ArrowRight
                    aria-hidden="true"
                    className="mb-1.5 h-6 w-6 shrink-0 text-[var(--bank-line-strong)]"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-snug text-[#4F566B]">
                      Tổng lãi &amp; phí mỗi 30 ngày
                    </p>
                    <p className="bank-stat mt-1 text-[34px] sm:text-[36px]">
                      350.000
                      <span className="ml-1 text-[20px] font-bold">đ</span>
                      <span className="ml-2 text-[15px] font-semibold tracking-normal text-[#4F566B]">
                        / 30 ngày
                      </span>
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-[14px] leading-relaxed text-[#4F566B] tabular-nums">
                  Lãi trong hạn 18,25%/năm (~1,5%/tháng, chuẩn Điều 468 BLDS: 150.000 đ/kỳ)
                  cộng phí thẩm định &amp; bảo quản kho két 200.000 đ/kỳ = 350.000 đ/30 ngày.
                  Tạm tính trọn 12 kỳ (30 ngày/kỳ): tổng lãi &amp; phí 4.200.000 đ, tổng gốc +
                  lãi + phí là 14.200.000 đ. Tất toán trước hạn 0 đ phí phạt.
                </p>
              </div>

              <div className="min-w-0 lg:col-span-7">
                <div className="bank-card p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[17px] font-bold leading-snug text-[var(--bank-navy-ink)]">
                      Phiếu minh họa khoản cầm tiêu biểu
                    </h3>
                    <span className="text-[14px] font-bold text-[var(--bank-navy)] tabular-nums">
                      #BLDS-468
                    </span>
                  </div>

                  <div className="mt-2 divide-y divide-[var(--bank-line)] tabular-nums">
                    {RATE_BREAKDOWN_ROWS.map((row) => (
                      <div
                        key={row.account}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold leading-snug text-[var(--bank-navy-ink)]">
                            {row.label}
                          </p>
                          <p className="mt-0.5 text-[14px] leading-snug text-[#667085]">
                            {row.account} • {row.rate}
                          </p>
                        </div>
                        <strong className="shrink-0 text-[16px] font-bold whitespace-nowrap text-[var(--bank-navy-ink)]">
                          {row.amount}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <div className="mt-1 flex items-center justify-between gap-3 border-t-2 border-[var(--bank-line-strong)] py-3.5 tabular-nums">
                    <span className="text-[15px] font-bold text-[var(--bank-navy-ink)]">
                      Tổng lãi &amp; phí mỗi 30 ngày
                    </span>
                    <strong className="text-[18px] font-extrabold whitespace-nowrap text-[var(--bank-navy)]">
                      350.000 đ
                    </strong>
                  </div>

                  <p className="mt-1 border-t border-[var(--bank-line)] pt-3.5 text-[14px] leading-relaxed text-[#4F566B]">
                    Giải ngân tiền mặt hoặc chuyển khoản Napas 24/7 miễn phí 100%.
                    Tổng chi phí trọn kỳ 30 ngày dao động 3,5–4,0% tùy nhóm tài sản (Ô tô 3,2% • Xe máy 3,5% • Điện thoại/Laptop/Máy ảnh 4,0%).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Zone 5: Interactive Brand & Model Valuation + 3–12 Month Integer VND Calculator */}
      <ValuationStudioSection initialModels={valuationModels} mode="home" />

      {/* Zone 6: Tamper-Evident Fresh Signature Seal */}
      <TamperSealShowcase />

      {/* Zone 7: Multi-Point Inspected Authentic Liquidation Showcase + 15m Reservation */}
      <LiquidationShowcase
        initialItems={liquidationCatalog.items}
        initialOffline={liquidationCatalog.isOffline}
        mode="home"
      />

      {/* Zone 8: Commitments + Illustrative Scenarios + Province-Grouped Branch Directory */}
      <TrustStoriesPressAndBranches initialBranches={branches} />

      {/* Zone 9: FAQ 6 câu — <summary> >= 44px tap target */}
      <section
        aria-labelledby="faq-446-heading"
        className="border-y border-[var(--bank-line)] bg-[var(--bank-canvas)] py-14 sm:py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl">
            <p className="bank-kicker justify-center">Câu hỏi thường gặp</p>
            <h2
              id="faq-446-heading"
              className="mt-3 text-center text-[24px] font-bold leading-[1.25] tracking-[-0.015em] text-[var(--bank-navy-ink)] sm:text-[28px]"
            >
              Thắc mắc thường gặp khi cầm cố tại {BRAND_446.brandName}
            </h2>
            <p className="mt-2 text-center text-[16px] leading-relaxed text-[#4F566B]">
              Đáp án ngắn gọn theo đúng hợp đồng &amp; chính sách đang áp dụng.
            </p>

            <div className="bank-card mt-8 divide-y divide-[var(--bank-line)] px-5 sm:px-7">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="group py-1">
                  <summary className="bank-focus flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15px] font-semibold leading-snug text-[var(--bank-navy-ink)] [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">{item.q}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[var(--bank-navy)] transition-transform duration-200 group-open:rotate-180"
                    />
                  </summary>
                  <div className="hidden pb-4 group-open:block">
                    <p className="text-[15px] leading-[1.6] text-[#4F566B]">
                      {item.a}
                    </p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
