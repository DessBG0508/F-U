/**
 * COLA DE ENVÍO DE EMAIL — F&U Perfumes.
 *
 * Cola DURABLE en base de datos (email_messages) + worker en proceso:
 *  · Sobrevive reinicios (los pendientes se reprocesan al arrancar).
 *  · Reintentos con BACKOFF exponencial: 1 min → 5 min → 30 min → 2 h,
 *    máx 5 intentos antes de marcar `failed`.
 *  · RATE LIMITING por proveedor: Resend 2 req/s; Brevo 300/día (plan
 *    free) — al llegar al límite el mensaje SE DIFIERE, no se pierde.
 *  · TRACKING: pixel de apertura + wrap de clics en marketing
 *    (EMAIL_TRACK_TRANSACTIONAL=1 para también en transaccionales).
 *  · Proveedores: Resend (transaccional) · Brevo (marketing) · dev
 *    (sin credenciales: se marca sent para vista previa/reenvío).
 *
 * ¿Por qué no BullMQ aquí? En este despliegue no hay Redis; la cola en
 * DB cumple el mismo contrato (reintentos + rate limit + durable) sin
 * infraestructura extra. El swap a BullMQ está documentado en
 * docs/EMAIL-INFRA.md §Cola (REDIS_URL + bullmq, misma función worker).
 */

import { renderEmail, siteBaseUrl, listUnsubscribeHeader } from "@/emails";
import type { EmailTemplateId } from "@/emails";
import {
  claimDueEmails,
  insertEmailMessage,
  markCartEmailSent,
  patchEmailMessage,
  listAbandonedCarts,
} from "@/lib/emails-store";
import { cacheIncrWindow } from "@/lib/cache";

/* =====================================================================
 * CONFIGURACIÓN
 * ===================================================================== */

const BACKOFF_MS = [60_000, 300_000, 1_800_000, 7_200_000];
const WORKER_INTERVAL_MS = 5_000; // tick: p=envío < 30 s en el peor caso
const BATCH_SIZE = 10;
const BREVO_DAILY_LIMIT = 290; // margen sobre los 300/día del plan free
const RESEND_PER_SECOND = 2;

export function mailProvidersConfigured(): { transactional: boolean; marketing: boolean } {
  return {
    transactional: Boolean(process.env.RESEND_API_KEY?.trim()),
    marketing: Boolean(process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()),
  };
}

function mailFrom(): string {
  return process.env.MAIL_FROM?.trim() || "F&U Perfumes <onboarding@resend.dev>";
}

function marketingFrom(): string {
  return process.env.MAIL_FROM_MARKETING?.trim() || mailFrom();
}

/* =====================================================================
 * PROVEEDORES (REST puro, sin SDK)
 * ===================================================================== */

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  text: string;
  listUnsub?: string;
};

type SendResult = { ok: boolean; providerId?: string; error?: string; retryable: boolean };

async function sendWithResend(args: SendArgs): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY ausente", retryable: false };
  // Rate limit: 2 req/s (soft limit de la API gratuita)
  const rl = await cacheIncrWindow("ratelimit", "resend:sec", 1000);
  if (rl.count > RESEND_PER_SECOND) {
    return { ok: false, error: "rate-limit resend (2/s)", retryable: true };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: mailFrom(),
        to: [args.to],
        subject: args.subject,
        html: args.html,
        text: args.text,
        headers: args.listUnsub ? { "List-Unsubscribe": args.listUnsub } : undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      const retryable = res.status === 429 || res.status >= 500;
      return { ok: false, error: `resend HTTP ${res.status}: ${body}`, retryable };
    }
    const json = (await res.json()) as { id?: string };
    return { ok: true, providerId: json.id, retryable: false };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "network",
      retryable: true,
    };
  }
}

async function sendWithBrevo(args: SendArgs): Promise<SendResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "BREVO_API_KEY ausente", retryable: false };
  // Rate limit diario del plan free (300/día) — contador compartido
  const day = new Date().toISOString().slice(0, 10);
  const rl = await cacheIncrWindow("ratelimit", `brevo:daily:${day}`, 24 * 60 * 60 * 1000);
  if (rl.count > BREVO_DAILY_LIMIT) {
    return { ok: false, error: "rate-limit brevo (300/día) — diferido 1 h", retryable: true };
  }
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: mailFrom().replace(/<.*>/, "").trim() || "F&U Perfumes", email: extractEmail(mailFrom()) },
        to: [{ email: args.to }],
        subject: args.subject,
        htmlContent: args.html,
        textContent: args.text,
        headers: args.listUnsub ? { "List-Unsubscribe": args.listUnsub } : undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      const retryable = res.status === 429 || res.status >= 500;
      return { ok: false, error: `brevo HTTP ${res.status}: ${body}`, retryable };
    }
    const json = (await res.json()) as { messageId?: string };
    return { ok: true, providerId: json.messageId, retryable: false };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "network",
      retryable: true,
    };
  }
}

function extractEmail(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return m ? m[1] : from;
}

/** Envía con el proveedor adecuado según categoría (o `dev` si no hay creds). */
async function sendEmail(row: { to: string; subject: string; html: string; text: string; category: string; listUnsub?: string }): Promise<{ provider: string; result: SendResult }> {
  const cfg = mailProvidersConfigured();
  // Marketing → Brevo (si está); cualquier categoría → Resend (si está);
  // sin credenciales → provider `dev` (marca sent para preview/reenvío).
  if (row.category === "marketing" && process.env.BREVO_API_KEY?.trim()) {
    return { provider: "brevo", result: await sendWithBrevo(row) };
  }
  if (cfg.transactional) {
    return { provider: "resend", result: await sendWithResend(row) };
  }
  // Fallback desarrollo/sandbox: se marca `sent` para vista previa + reenvío
  console.log(
    `[mail:dev] → ${row.to} · "${row.subject}" (${row.html.length} chars) — configura RESEND_API_KEY/BREVO_API_KEY para envío real`
  );
  return { provider: "dev", result: { ok: true, providerId: `dev-${Date.now()}`, retryable: false } };
}

/* =====================================================================
 * TRACKING (pixel + wrap de clics)
 * ===================================================================== */

const PIXEL = (id: string, base: string) =>
  `<img src="${base}/api/e/o/${id}.gif" width="1" height="1" alt="" style="display:block;border:0;outline:none;" />`;

function injectTracking(
  id: string,
  html: string,
  base: string,
  trackLinks: boolean
): string {
  let out = html;
  // El enlace de baja recibe &ref=<id>: la baja queda atribuida al email
  // que la generó (evento `unsubscribe` en email_events).
  out = out.replace(
    /href="(https?:\/\/[^"]*\/api\/e\/unsub\?[^"]*)"/g,
    (match, url: string) => (url.includes("ref=") ? match : `href="${url}&ref=${id}"`)
  );
  if (trackLinks) {
    out = out.replace(/href="(https?:\/\/[^"]+)"/g, (match, url: string) => {
      // Nunca se intercepta el enlace de baja (debe ir directo)
      if (url.includes("/api/e/")) return match;
      return `href="${base}/api/e/c/${id}?u=${encodeURIComponent(url)}"`;
    });
  }
  // Pixel antes de </body> (o al final si el cliente no cierra body)
  if (out.includes("</body>")) {
    out = out.replace("</body>", `${PIXEL(id, base)}</body>`);
  } else {
    out += PIXEL(id, base);
  }
  return out;
}

/* =====================================================================
 * API PÚBLICA
 * ===================================================================== */

export type EnqueueOptions = {
  userId?: string | null;
  orderId?: string | null;
  base?: string;
};

/**
 * enqueue — renderiza la plantilla (fallo explícito si faltan vars),
 * guarda el snapshot en la cola y dispara el worker. Devuelve el id.
 */
export async function enqueueEmail(
  template: EmailTemplateId,
  to: string,
  vars: Record<string, unknown>,
  opts: EnqueueOptions = {}
): Promise<string | null> {
  const base = siteBaseUrl(opts.base);
  const rendered = await renderEmail(template, vars, { to, base });
  const row = await insertEmailMessage({
    to,
    subject: rendered.subject,
    template,
    category: rendered.category,
    payload: JSON.stringify(vars ?? {}),
    html: rendered.html,
    text: rendered.text,
    userId: opts.userId ?? null,
    orderId: opts.orderId ?? null,
  });
  // Envío inmediato (fuera del tick): criterio "welcome < 30 s"
  void tickWorker().catch((e) => console.error("[mail-queue] tick:", e));
  return row.id;
}

/* =====================================================================
 * WORKER
 * ===================================================================== */

let workerTimer: ReturnType<typeof setInterval> | null = null;
let processing = false;
let ticks = 0;

export function startEmailWorker(): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void tickWorker().catch((error) =>
      console.error("[mail-queue] worker:", error)
    );
  }, WORKER_INTERVAL_MS);
  // Evita mantener vivo el proceso por la cola (serverless-friendly)
  (workerTimer as unknown as { unref?: () => void }).unref?.();
  console.log("[mail-queue] worker iniciado (tick 5 s)");
}

export async function tickWorker(): Promise<void> {
  if (processing) return;
  processing = true;
  try {
    startEmailWorker();
    await processDueEmails();
    // Escaneo de carritos abandonados cada 12 ticks (~1 min)
    ticks += 1;
    if (ticks % 12 === 0) {
      await processAbandonedCarts();
    }
  } finally {
    processing = false;
  }
}

async function processDueEmails(): Promise<void> {
  const due = await claimDueEmails(BATCH_SIZE);
  for (const row of due) {
    try {
      const base = siteBaseUrl();
      const trackLinks =
        row.category === "marketing" || process.env.EMAIL_TRACK_TRANSACTIONAL === "1";
      const html = injectTracking(row.id, row.html, base, trackLinks);

      const { provider, result } = await sendEmail({
        to: row.to,
        subject: row.subject,
        html,
        text: row.text,
        category: row.category,
        listUnsub:
          row.category === "marketing"
            ? listUnsubscribeHeader(row.to, base)
            : undefined,
      });

      if (result.ok) {
        await patchEmailMessage(row.id, {
          status: "sent",
          provider,
          providerId: result.providerId ?? null,
          error: null,
          sentAt: new Date().toISOString(),
        });
      } else if (result.retryable && row.attempts < row.maxAttempts) {
        const backoff = BACKOFF_MS[Math.min(row.attempts - 1, BACKOFF_MS.length - 1)];
        await patchEmailMessage(row.id, {
          status: "pending",
          error: (result.error ?? "").slice(0, 400),
          nextAttemptAt: new Date(Date.now() + backoff).toISOString(),
        });
      } else {
        await patchEmailMessage(row.id, {
          status: "failed",
          provider,
          error: (result.error ?? "").slice(0, 400),
        });
        console.error(`[mail-queue] email ${row.id} FAILED tras ${row.attempts} intentos: ${result.error}`);
      }
    } catch (error) {
      // Error inesperado → reintenta con backoff si quedan intentos
      const retryable = row.attempts < row.maxAttempts;
      await patchEmailMessage(row.id, {
        status: retryable ? "pending" : "failed",
        error: (error instanceof Error ? error.message : String(error)).slice(0, 400),
        ...(retryable
          ? {
              nextAttemptAt: new Date(
                Date.now() + BACKOFF_MS[Math.min(row.attempts - 1, BACKOFF_MS.length - 1)]
              ).toISOString(),
            }
          : {}),
      }).catch(() => {});
      console.error("[mail-queue] error procesando email:", error);
    }
  }
}

/* =====================================================================
 * CARRITO ABANDONADO (1 h, dedup 24 h, solo con email conocido)
 * ===================================================================== */

async function processAbandonedCarts(): Promise<void> {
  try {
    const stale = await listAbandonedCarts(60 * 60 * 1000);
    const base = siteBaseUrl();
    for (const cart of stale) {
      let items: { name: string; sizeLabel: string; qty: number; price: number }[] = [];
      try {
        items = JSON.parse(cart.items) as typeof items;
      } catch {
        items = [];
      }
      if (items.length === 0) {
        await markCartEmailSent(cart.sid);
        continue;
      }
      await enqueueEmail("abandoned_cart", cart.email, {
        name: cart.userName ?? undefined,
        items: items.slice(0, 6),
        total: cart.total,
        cartUrl: `${base}/`,
      });
      await markCartEmailSent(cart.sid);
      console.log(`[mail-queue] abandoned_cart encolado para ${cart.email}`);
    }
  } catch (error) {
    console.error("[mail-queue] abandoned carts:", error);
  }
}
