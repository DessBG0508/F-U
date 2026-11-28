/**
 * Envío de correo transaccional — F&U Perfumes (compliance LFPDPPP).
 *
 * Proveedor: Resend (REST API, sin SDK). Se activa definiendo en .env:
 *   RESEND_API_KEY=re_…
 *   MAIL_FROM="F&U Perfumes <no-reply@fuperfumes.com>"
 *
 * Sin proveedor configurado el envío NO se pierde: se registra en
 * consola (server log) y se marca `delivered: false` para que el panel
 * de administración muestre el enlace/acción pendiente. Esto permite
 * operar el doble opt-in y las confirmaciones ARCO en desarrollo y en
 * producción sin dependencia dura de un proveedor externo.
 */

export type MailPayload = {
  to: string;
  subject: string;
  html: string;
};

export type MailResult = {
  delivered: boolean;
  provider: "resend" | "console";
  error?: string;
};

function fromAddress(): string {
  return process.env.MAIL_FROM?.trim() || "F&U Perfumes <onboarding@resend.dev>";
}

export function mailerConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function sendMail(payload: MailPayload): Promise<MailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!apiKey) {
    console.log(
      `[mail] (sin proveedor) Para: ${payload.to} · Asunto: ${payload.subject}\n` +
        `[mail] Configura RESEND_API_KEY en .env para el envío real.`
    );
    return { delivered: false, provider: "console" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error("[mail] resend error:", res.status, body.slice(0, 200));
      return { delivered: false, provider: "resend", error: `HTTP ${res.status}` };
    }
    return { delivered: true, provider: "resend" };
  } catch (error) {
    console.error("[mail] sendMail:", error);
    return {
      delivered: false,
      provider: "resend",
      error: error instanceof Error ? error.message : "network",
    };
  }
}

/* ---------- Plantillas (marca F&U: pearl/ink/gold) ---------- */

function layout(title: string, body: string, cta?: { label: string; url: string }): string {
  return `
  <div style="background:#f7f3ec;padding:32px 16px;font-family:Georgia,serif;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:20px;padding:36px;border:1px solid #e8e0d2;">
      <p style="margin:0;font-size:13px;letter-spacing:3px;color:#b89968;">F&U&nbsp;PERFUMES</p>
      <h1 style="margin:14px 0 18px;font-size:22px;color:#2a1f26;">${title}</h1>
      <div style="font-size:14px;line-height:1.7;color:#4a4148;font-family:Helvetica,Arial,sans-serif;">${body}</div>
      ${
        cta
          ? `<p style="margin:26px 0 8px;"><a href="${cta.url}" style="display:inline-block;background:#2a1f26;color:#f7f3ec;text-decoration:none;padding:12px 26px;border-radius:999px;font-size:13px;font-family:Helvetica,Arial,sans-serif;">${cta.label}</a></p>
             <p style="font-size:11px;color:#8d8378;font-family:Helvetica,Arial,sans-serif;">Si el botón no funciona, copia este enlace:<br>${cta.url}</p>`
          : ""
      }
      <p style="margin-top:28px;font-size:11px;color:#8d8378;border-top:1px solid #eee6d8;padding-top:14px;font-family:Helvetica,Arial,sans-serif;">
        Entrega personal · Recogida con cita · Por encargo, sin envíos · atencion@fuperfumes.com
      </p>
    </div>
  </div>`;
}

export function newsletterConfirmMail(name: string, confirmUrl: string): MailPayload {
  return {
    to: "",
    subject: "Confirma tu suscripción al Círculo F&U",
    html: layout(
      "Una última confirmación, por favor",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>Recibimos tu solicitud para unirte al Círculo F&U (boletín y promociones).
       Confirma tu correo para completar la suscripción — es nuestra garantía de
       que nadie recibe nuestro boletín sin haberlo pedido.</p>
       <p>Si no fuiste tú, ignora este mensaje y no se registrará ningún consentimiento.</p>`,
      { label: "Confirmar mi suscripción", url: confirmUrl }
    ),
  };
}

export function accountCancelledMail(name: string, email: string, deadline: Date): MailPayload {
  return {
    to: email,
    subject: "Confirmación de cancelación de cuenta · F&U Perfumes",
    html: layout(
      "Tu cuenta ha sido cancelada",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>Hemos recibido y atendido tu solicitud de cancelación (derecho ARCO de
       cancelación). A partir de ahora tu cuenta no puede iniciar sesión.</p>
       <p>Tus datos personales permanecerán bloqueados y únicamente conservaremos
       lo que la ley fiscal nos obliga a guardar, bajo restricción de tratamiento.
       La anonimización definitiva se ejecutará el
       <strong>${deadline.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}</strong>
       (90 días naturales).</p>
       <p>Si te retractas, escríbenos a atencion@fuperfumes.com antes de esa fecha
       y reactivaremos tu cuenta sin pérdida de datos.</p>`
    ),
  };
}

/* ---------- Plantillas del sistema de pagos híbrido ---------- */

type BankInfo = {
  reference: string;
  amount: number;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  clabe?: string;
  swift?: string;
  instructions?: string;
  expiresAt?: string;
};

const mxn = (n: number) => `$${n.toLocaleString("es-MX")} MXN`;

export function transferInstructionsMail(
  name: string,
  email: string,
  i: BankInfo
): MailPayload {
  const deadline = i.expiresAt
    ? new Date(i.expiresAt).toLocaleString("es-MX", {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "72 horas";
  const row = (label: string, value?: string) =>
    value
      ? `<tr><td style="padding:4px 0;color:#8d8378;font-size:12.5px;">${label}</td><td style="padding:4px 0;text-align:right;font-family:monospace;font-size:13px;color:#2a1f26;">${value}</td></tr>`
      : "";
  return {
    to: email,
    subject: `Instrucciones de transferencia · ${i.reference} · F&U Perfumes`,
    html: layout(
      "Tu pedido entra en preparación al confirmar el anticipo",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>Gracias por tu encargo. Para reservarlo, realiza una transferencia del
       <strong>anticipo (${mxn(i.amount)} — 50% del total)</strong> con este
       <strong>concepto exacto</strong>. El 50% restante se paga al momento de la entrega personal:</p>
       <p style="text-align:center;margin:18px 0;"><span style="display:inline-block;background:#2a1f26;color:#f7f3ec;font-family:monospace;letter-spacing:4px;padding:10px 22px;border-radius:12px;font-size:16px;">${i.reference}</span></p>
       <table style="width:100%;border-collapse:collapse;background:#fbf6f2;border-radius:14px;padding:12px;">
         ${row("Banco", i.bankName)}
         ${row("Titular", i.accountHolder)}
         ${row("Cuenta", i.accountNumber)}
         ${row("CLABE", i.clabe)}
         ${row("SWIFT / BIC", i.swift)}
         ${row("Anticipo (50% del total)", mxn(i.amount))}
         ${row("Concepto", i.reference)}
       </table>
       <p style="margin-top:14px;">Después sube tu comprobante desde
       <a href="/cuenta" style="color:#b89968;">tu cuenta</a> antes de
       <strong>${deadline}</strong> (72 h). Validaremos el anticipo, tu
       fragancia entrará en preparación (~2 semanas) y liquidas el resto al entregar.</p>
       ${i.instructions ? `<p style="font-size:12.5px;color:#8d8378;">${i.instructions}</p>` : ""}`
    ),
  };
}

export function comprobanteReceivedMail(
  name: string,
  email: string,
  reference: string
): MailPayload {
  return {
    to: email,
    subject: `Comprobante recibido · ${reference} · F&U Perfumes`,
    html: layout(
      "Hemos recibido tu comprobante",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>El comprobante del pago <strong>${reference}</strong> ya lo recibimos.
       Lo revisaremos personalmente y te avisaremos en cuanto validemos
       la transferencia; entonces tu pedido entrará en preparación.</p>
       <p>Puedes seguir el estado en cualquier momento desde
       <a href="/cuenta" style="color:#b89968;">tu cuenta</a>.</p>`
    ),
  };
}

export function paymentValidatedMail(
  name: string,
  email: string,
  reference: string
): MailPayload {
  return {
    to: email,
    subject: `Pago confirmado · ${reference} · F&U Perfumes`,
    html: layout(
      "Pago confirmado — ¡tu fragancia está en camino!",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>Hemos validado el pago de <strong>${reference}</strong>. Tu pedido
       queda confirmado y <strong>entra en preparación</strong>: confirmamos
       tu fragancia original con nuestro proveedor y estará lista en ~2 semanas.</p>
       <p>Te contactaremos para coordinar la entrega personal (recogida con cita,
       sin envíos). Gracias por confiar en F&U.</p>`
    ),
  };
}

export function paymentRejectedMail(
  name: string,
  email: string,
  reference: string,
  reason: string
): MailPayload {
  return {
    to: email,
    subject: `Pago rechazado · ${reference} · F&U Perfumes`,
    html: layout(
      "No hemos podido validar tu pago",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>El comprobante de <strong>${reference}</strong> no pudo validarse con
       el siguiente motivo:</p>
       <p style="background:#fbf6f2;border-left:3px solid #b89968;padding:10px 14px;border-radius:8px;font-size:13.5px;">${reason}</p>
       <p>Puedes volver a subir el comprobante correcto desde
       <a href="/cuenta" style="color:#b89968;">tu cuenta</a> (te generamos una
       referencia nueva) o escribirnos a atencion@fuperfumes.com si crees que es
       un error. Seguimos reservando tu encargo.</p>`
    ),
  };
}

export function orderStatusMail(
  name: string,
  email: string,
  reference: string,
  statusLabel: string
): MailPayload {
  return {
    to: email,
    subject: `Tu encargo ${reference} · ${statusLabel} · F&U Perfumes`,
    html: layout(
      "Tu encargo se ha actualizado",
      `<p>Hola${name ? ` <strong>${name}</strong>` : ""}:</p>
       <p>El estado de tu pedido <strong>${reference}</strong> es ahora:
       <strong>${statusLabel}</strong>.</p>
       <p>Consulta los detalles en
       <a href="/cuenta" style="color:#b89968;">tu cuenta</a> o escríbenos a
       atencion@fuperfumes.com para cualquier duda.</p>`
    ),
  };
}
