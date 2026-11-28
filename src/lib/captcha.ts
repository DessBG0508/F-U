/**
 * Protección anti-bot — F&U Perfumes.
 *
 * Dos capas, sin tracking:
 *  1. Cloudflare Turnstile SIEMPRE que TURNSTILE_SECRET_KEY esté definido
 *     (verificación server-side del token del widget).
 *  2. Honeypot + tiempo mínimo de relleno como capa base (activa sin claves):
 *     · `hp` debe llegar vacío — los bots rellenan todos los inputs.
 *     · `ft` (form time) no puede ser < 1200 ms — los bots envían al instante.
 */

export type BotCheck = { ok: boolean; error?: string };

export type BotPayload = {
  hp?: string;
  ft?: number;
  turnstileToken?: string;
};

const MIN_FORM_MS = 1200;

function honeypotCheck(payload: BotPayload): BotCheck {
  if (typeof payload.hp === "string" && payload.hp.trim().length > 0) {
    return { ok: false, error: "Solicitud rechazada por protección anti-bot" };
  }
  if (
    typeof payload.ft === "number" &&
    payload.ft >= 0 &&
    payload.ft < MIN_FORM_MS
  ) {
    return { ok: false, error: "Demasiado rápido — inténtalo de nuevo" };
  }
  return { ok: true };
}

async function turnstileCheck(
  token: string | undefined,
  ip: string
): Promise<BotCheck> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return { ok: true }; // modo honeypot (sin claves configuradas)
  if (!token) {
    return { ok: false, error: "Completa la verificación anti-bot" };
  }
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success
      ? { ok: true }
      : { ok: false, error: "Verificación anti-bot fallida — inténtalo de nuevo" };
  } catch {
    return { ok: false, error: "Verificación anti-bot no disponible" };
  }
}

/** Ejecuta Turnstile (si está configurado) y luego el honeypot. */
export async function botGuard(
  payload: BotPayload,
  ip: string
): Promise<BotCheck> {
  const turnstile = await turnstileCheck(payload.turnstileToken, ip);
  if (!turnstile.ok) return turnstile;
  return honeypotCheck(payload);
}
