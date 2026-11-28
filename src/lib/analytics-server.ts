/**
 * ANALYTICS SERVER — F&U Perfumes.
 *
 * Recibe los eventos del funnel (add_to_cart, checkout_start,
 * checkout_complete, newsletter_signup…) desde /api/analytics/event y
 * los eventos server-side (newsletter/orders), los persiste first-party
 * (analytics_events, dual-backend) y los REENVÍA a los proveedores si
 * hay credenciales — fire-and-forget, nunca bloquean la respuesta:
 *
 *  · GA4 Measurement Protocol:
 *      GA4_MEASUREMENT_ID=G-XXXXXXX
 *      GA4_API_SECRET=…
 *  · Mixpanel:
 *      MIXPANEL_TOKEN=…
 *
 * Sin credenciales los eventos solo quedan en la DB local (cero coste,
 * datos propios → panel admin / export).
 */

import { trackAnalyticsEvent } from "@/lib/data";
import { incrCounter } from "@/lib/monitoring";

const EVENT_NAMES = [
  "add_to_cart",
  "checkout_start",
  "checkout_complete",
  "newsletter_signup",
  "search",
  "product_view",
] as const;

export type AnalyticsEventName = (typeof EVENT_NAMES)[number] | (string & {});

export type TrackInput = {
  name: AnalyticsEventName;
  props?: Record<string, unknown>;
  sessionId?: string;
  userId?: string | null;
  path?: string;
  referrer?: string;
  userAgent?: string;
};

/** GA4: nombres de evento en snake_case ya; parámetros string/number.
 *
 * checkout_complete → `purchase_server` (NO el canónico `purchase`):
 * el `purchase` oficial lo emite el CLIENTE vía gtag (misma sesión _ga,
 * imprescindible para conversiones de Google Ads). El MP server-side
 * sirve de reconciliación anti-pérdida — con nombre distinto para no
 * duplicar conversión.
 */
type Ga4MpItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

async function forwardGa4(input: TrackInput): Promise<void> {
  const id = process.env.GA4_MEASUREMENT_ID;
  const secret = process.env.GA4_API_SECRET;
  if (!id || !secret) return;

  const isPurchase = input.name === "checkout_complete";
  const detail = Array.isArray(input.props?.items_detail)
    ? (input.props.items_detail as Record<string, unknown>[])
    : [];
  const mpItems: Ga4MpItem[] = detail.map((i) => ({
    item_id: String(i.productId ?? i.slug ?? ""),
    item_name: String(i.name ?? ""),
    ...(i.sizeLabel ? { item_variant: String(i.sizeLabel) } : {}),
    price: Number(i.price ?? 0),
    quantity: Number(i.qty ?? 1),
  }));

  const ga4Name = isPurchase ? "purchase_server" : input.name;
  const params: Record<string, unknown> = {
    ...(input.props ?? {}),
    path: input.path ?? "",
    engagement_time_msec: 100,
  };
  if (isPurchase) {
    params.transaction_id = String(input.props?.order ?? "");
    params.currency = "MXN";
    params.value = Number(input.props?.total ?? 0);
    if (mpItems.length) params.items = mpItems;
    delete params.items_detail;
  }

  try {
    await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(id)}&api_secret=${encodeURIComponent(secret)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: input.sessionId || "server",
          non_personalized_ads: true,
          events: [{ name: ga4Name, params }],
        }),
        signal: AbortSignal.timeout(2500),
      }
    );
    incrCounter("ga4.forwarded");
  } catch {
    incrCounter("ga4.errors"); // silencioso: analytics nunca rompe
  }
}

/** Mixpanel: track endpoint con payload base64. */
async function forwardMixpanel(input: TrackInput): Promise<void> {
  const token = process.env.MIXPANEL_TOKEN;
  if (!token) return;
  try {
    const payload = [
      {
        event: input.name,
        properties: {
          token,
          distinct_id: input.sessionId || "server",
          time: Math.floor(Date.now() / 1000),
          $current_url: input.path ?? "",
          ...(input.props ?? {}),
        },
      },
    ];
    await fetch("https://api.mixpanel.com/track?strict=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: Buffer.from(JSON.stringify(payload)).toString("base64") }),
      signal: AbortSignal.timeout(2500),
    });
    incrCounter("mixpanel.forwarded");
  } catch {
    incrCounter("mixpanel.errors");
  }
}

/**
 * trackServerEvent — persiste + reenvía (fire-and-forget los forwards).
 * Usar desde route handlers (newsletter, orders) y desde la API de eventos.
 */
export async function trackServerEvent(input: TrackInput): Promise<void> {
  try {
    await trackAnalyticsEvent({
      name: input.name,
      props: input.props,
      sessionId: input.sessionId,
      userId: input.userId,
      path: input.path,
      referrer: input.referrer,
      userAgent: input.userAgent,
    });
    incrCounter(`events.${input.name}`);
  } catch (error) {
    console.error("[analytics] persistencia falló:", error);
    incrCounter("events.errors");
  }
  // Reenvío en paralelo sin await (no bloquea la respuesta al cliente)
  void forwardGa4(input);
  void forwardMixpanel(input);
}
