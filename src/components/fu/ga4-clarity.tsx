"use client";

import Script from "next/script";
import { Analytics as VercelAnalytics } from "@vercel/analytics/react";

/**
 * ANALYTICS + CLARITY — carga condicional sin degradar Web Vitals.
 *
 *  · GA4 (NEXT_PUBLIC_GA4_ID): gtag.js afterInteractive + Enhanced
 *    Ecommerce. Los eventos del funnel llegan por dos vías:
 *      – cliente: window.dataLayer push desde analytics-client.ts
 *        (view_item, add_to_cart, begin_checkout…)
 *      – servidor: Measurement Protocol desde analytics-server.ts
 *        (purchase = checkout_complete, con transacción y items).
 *  · Microsoft Clarity (NEXT_PUBLIC_CLARITY_ID): heatmaps + session
 *    replay gratis, sin PII, carga diferida.
 *  · Vercel Analytics: web vitals first-party (siempre activo en prod).
 *
 * Sin env vars todo esto es NO-OP: la tienda funciona y los eventos
 * quedan en la DB propia (analytics_events) — mismo patrón de
 * degradación elegante que el resto de la plataforma.
 */

const GA4_ID = process.env.NEXT_PUBLIC_GA4_ID;
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_ID;

export function Analytics() {
  return (
    <>
      <VercelAnalytics />
      {GA4_ID && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              window.gtag = window.gtag || gtag;
              gtag('js', new Date());
              gtag('config', '${GA4_ID}', {
                send_page_view: true,
                currency: 'MXN'
              });
            `}
          </Script>
        </>
      )}
      {CLARITY_ID && (
        <Script id="clarity-init" strategy="lazyOnload">
          {`
            (function(c,l,a,r,i,t,y){
              c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
              t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
              y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window,document,"clarity","script","${CLARITY_ID}");
          `}
        </Script>
      )}
    </>
  );
}
