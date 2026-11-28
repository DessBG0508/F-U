"use client";

/**
 * ANALYTICS CLIENT — F&U Perfumes.
 *
 * trackEvent(name, props) hace DOS cosas:
 *  1. POST /api/analytics/event (keepalive) — first-party en analytics_events
 *     y reenvío a GA4 (Measurement Protocol) / Mixpanel desde el backend.
 *  2. window.dataLayer push directo si gtag.js está cargado
 *     (NEXT_PUBLIC_GA4_ID) — Enhanced Ecommerce con la MISMA sesión de GA4,
 *     imprescindible para conversiones de Google Ads.
 *
 * sessionId anónimo en localStorage (fu_anon_sid): sin cookies de terceros,
 * cumple LFPDPPP/GDPR. Fire-and-forget: nunca bloquea la interacción.
 *
 * Mapa de eventos GA4 (Enhanced Ecommerce):
 *   view_item · add_to_cart · begin_checkout (← checkout_start) ·
 *   purchase (checkout_success — vía trackPurchase, con transaction_id).
 * El server graba checkout_complete → purchase_server en GA4 MP
 * (no canónico a propósito: evita doble conteo con el client-side).
 */

import { apiFetch } from "@/lib/api-client";

const SID_KEY = "fu_anon_sid";

function sessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let sid = localStorage.getItem(SID_KEY);
    if (!sid || sid.length < 8) {
      sid = `anon-${crypto.randomUUID().slice(0, 16)}`;
      localStorage.setItem(SID_KEY, sid);
    }
    return sid;
  } catch {
    return "anon-unknown";
  }
}

export type TrackProps = Record<string, string | number | boolean | null>;

/* GA4: alias de nombres internos → nombres canónicos de Enhanced Ecommerce. */
const GA4_ALIAS: Record<string, string> = {
  checkout_start: "begin_checkout",
  checkout_complete: "purchase_server",
};

type Ga4Item = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  item_brand?: string;
  item_category?: string;
  price: number;
  quantity: number;
};

/** Item de carrito interno → formato GA4 Enhanced Ecommerce. */
export function toGa4Item(
  i: {
    productId?: string;
    slug?: string;
    name?: string;
    sizeLabel?: string;
    price: number;
    qty?: number;
  },
  index = 0
): Ga4Item {
  return {
    item_id: i.productId ?? i.slug ?? "",
    item_name: i.name ?? "",
    ...(i.sizeLabel ? { item_variant: i.sizeLabel } : {}),
    item_brand: "F&U Perfumes",
    price: i.price,
    quantity: i.qty ?? 1,
    ...(index > 0 ? {} : {}),
  };
}

/** push directo a gtag/dataLayer — no-op si GA4 no está activado. */
function pushGa4(name: string, params: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  };
  try {
    if (typeof w.gtag === "function") {
      w.gtag("event", GA4_ALIAS[name] ?? name, params);
    } else {
      // dataLayer existe aunque gtag aún no: push como objeto gtag válido.
      (w.dataLayer ??= []).push({
        event: GA4_ALIAS[name] ?? name,
        ecommerce: params.ecommerce,
        ...(params.ecommerce ? {} : params),
      });
    }
  } catch {
    /* silencioso — analytics nunca rompe la UX */
  }
}

/** Construye el bloque ecommerce de GA4 a partir de props sueltos o items. */
function ga4Ecommerce(
  props: TrackProps,
  items?: Parameters<typeof toGa4Item>[0][]
): Record<string, unknown> {
  const value = Number(props.value ?? 0) || undefined;
  const ga4Items =
    items && items.length > 0
      ? items.map((i, idx) => toGa4Item(i, idx))
      : props.product_id
        ? [
            toGa4Item({
              productId: String(props.product_id),
              slug: String(props.slug ?? ""),
              name: String(props.name ?? ""),
              sizeLabel: props.size_ml ? `${props.size_ml} ml` : undefined,
              price: Number(props.price ?? 0),
              qty: Number(props.qty ?? 1),
            }),
          ]
        : undefined;
  return {
    currency: "MXN",
    ...(value ? { value } : {}),
    ...(ga4Items ? { items: ga4Items } : {}),
  };
}

export function trackEvent(name: string, props?: TrackProps): void {
  const p = props ?? {};
  const hasEcommerce =
    name === "view_item" || name === "add_to_cart" || name === "checkout_start";
  try {
    // apiFetch añade el token CSRF y el header x-fu-anon-sid; keepalive
    // para que el evento sobreviva al cierre de pestaña (checkout).
    void apiFetch("/api/analytics/event", {
      method: "POST",
      body: {
        name,
        props: p,
        sessionId: sessionId(),
        path: typeof window !== "undefined" ? window.location.pathname : "",
        referrer:
          typeof document !== "undefined" ? document.referrer.slice(0, 200) : "",
      },
      keepalive: true,
    }).catch(() => {
      /* silencioso */
    });
    // Puente GA4 client-side (misma sesión _ga → conversiones de Ads).
    pushGa4(name, {
      ...p,
      ...(hasEcommerce ? { ecommerce: ga4Ecommerce(p) } : {}),
    });
    if (process.env.NODE_ENV !== "production") {
      console.debug("[analytics]", name, p);
    }
  } catch {
    /* silencioso */
  }
}

/**
 * trackPurchase — GA4 Enhanced Ecommerce `purchase` CLIENT-SIDE al
 * confirmarse la reserva (criterio: GA4 recibe purchase tras checkout).
 * La BD first-party NO se toca aquí: el servidor ya grabó
 * checkout_complete en /api/orders (una sola fuente de verdad).
 */
export function trackPurchase(
  items: Parameters<typeof toGa4Item>[0][],
  opts: { transactionId: string; value: number; method?: string }
): void {
  pushGa4("purchase", {
    transaction_id: opts.transactionId,
    currency: "MXN",
    value: opts.value,
    ...(opts.method ? { payment_method: opts.method } : {}),
    ecommerce: {
      transaction_id: opts.transactionId,
      currency: "MXN",
      value: opts.value,
      items: items.map((i, idx) => toGa4Item(i, idx)),
    },
  });
  if (process.env.NODE_ENV !== "production") {
    console.debug("[analytics] purchase (GA4 client)", opts);
  }
}
