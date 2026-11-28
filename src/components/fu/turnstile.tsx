"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Widget de Cloudflare Turnstile (sin tracking, alternativa a reCAPTCHA).
 *
 * Solo se renderiza si NEXT_PUBLIC_TURNSTILE_SITE_KEY está definida en
 * .env — de lo contrario los formularios quedan protegidos solo con el
 * honeypot (ver src/lib/captcha.ts) y no se carga ningún script externo.
 */

type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: { sitekey: string; callback: (token: string) => void }
  ) => string;
  reset: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_ID = "cf-turnstile-script";

export function TurnstileWidget({
  onToken,
}: {
  onToken: (token: string) => void;
}) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const ref = useRef<HTMLDivElement>(null);
  const rendered = useRef(false);

  const renderWidget = useCallback(() => {
    if (!siteKey || !ref.current || rendered.current) return;
    if (!window.turnstile) return;
    rendered.current = true;
    window.turnstile.render(ref.current, {
      sitekey: siteKey,
      callback: onToken,
    });
  }, [siteKey, onToken]);

  useEffect(() => {
    if (!siteKey) return;
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      renderWidget();
      return;
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [siteKey, renderWidget]);

  if (!siteKey) return null;
  return <div ref={ref} className="my-2 min-h-[65px]" aria-label="Verificación anti-bot" />;
}
