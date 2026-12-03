'use client';

import { useEffect } from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import type { AdTrackingConfig } from '@/lib/ad-tracking-config';
import {
  captureAdAttributionFromUrl,
  setRuntimeAdConfig,
  trackContactClick,
} from '@/lib/ad-tracking';

interface AdTrackingScriptsProps {
  readonly config: AdTrackingConfig;
}

export function AdTrackingScripts({ config }: AdTrackingScriptsProps) {
  const pathname = usePathname();

  useEffect(() => {
    setRuntimeAdConfig(config);
    captureAdAttributionFromUrl();
  }, [config, pathname]);

  // Delegated listener for Hotline, Zalo & SMS conversion clicks across the entire portal
  useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      const href = (anchor.getAttribute('href') || '').trim().toLowerCase();
      if (!href) {
        return;
      }

      const section = anchor.closest('header')
        ? 'header'
        : anchor.closest('footer')
          ? 'footer'
          : anchor.closest('aside, [role="navigation"]')
            ? 'floating_dock'
            : anchor.closest('[role="dialog"]')
              ? 'modal'
              : 'page';

      if (href.startsWith('tel:')) {
        trackContactClick({ channel: 'hotline', location: section });
      } else if (href.includes('zalo.me/')) {
        trackContactClick({ channel: 'zalo', location: section });
      } else if (href.startsWith('sms:')) {
        trackContactClick({ channel: 'sms', location: section });
      }
    }

    document.addEventListener('click', handleDocumentClick, { passive: true });
    return () => {
      document.removeEventListener('click', handleDocumentClick);
    };
  }, []);

  const primaryGoogleTagId = config.ga4Id || config.googleAdsId;

  return (
    <>
      {/* 1. Google Tag Manager */}
      {config.gtmId && (
        <>
          <Script
            id="thaoty-gtm-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(config.gtmId)});`,
            }}
          />
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(config.gtmId)}`}
              height="0"
              width="0"
              style={{ display: 'none', visibility: 'hidden' }}
              title="Google Tag Manager"
            />
          </noscript>
        </>
      )}

      {/* 2. Google Analytics 4 & Google Ads (gtag.js) */}
      {primaryGoogleTagId && (
        <>
          <Script
            id="thaoty-gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primaryGoogleTagId)}`}
            strategy="afterInteractive"
          />
          <Script
            id="thaoty-gtag-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: [
                'window.dataLayer = window.dataLayer || [];',
                'function gtag(){dataLayer.push(arguments);}',
                'window.gtag = gtag;',
                "gtag('js', new Date());",
                ...(config.ga4Id
                  ? [`gtag('config', ${JSON.stringify(config.ga4Id)}, { anonymize_ip: true });`]
                  : []),
                ...(config.googleAdsId
                  ? [`gtag('config', ${JSON.stringify(config.googleAdsId)});`]
                  : []),
              ].join('\n'),
            }}
          />
        </>
      )}

      {/* 3. Meta / Facebook Pixel */}
      {config.metaPixelId && (
        <Script
          id="thaoty-meta-pixel"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(config.metaPixelId)});fbq('track','PageView');`,
          }}
        />
      )}

      {/* 4. TikTok Pixel */}
      {config.tiktokPixelId && (
        <Script
          id="thaoty-tiktok-pixel"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var i='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement('script');o.type='text/javascript';o.async=!0;o.src=i+'?sdkid='+e+'&lib='+t;var a=d.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load(${JSON.stringify(config.tiktokPixelId)});ttq.page();}(window,document,'ttq');`,
          }}
        />
      )}

      {/* 5. Zalo Ads Pixel */}
      {config.zaloPixelId && (
        <Script
          id="thaoty-zalo-pixel"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,id){w.za=w.za||{_q:[],track:function(e,p){this._q.push([e,p]);}};var s=d.createElement('script');s.async=true;s.src='https://za.zdn.vn/v3/za.js?id='+encodeURIComponent(id);var f=d.getElementsByTagName('script')[0];f.parentNode.insertBefore(s,f);})(window,document,${JSON.stringify(config.zaloPixelId)});`,
          }}
        />
      )}
    </>
  );
}
