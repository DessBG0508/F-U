"use client";

import { Loader2, MailCheck, MailX, RefreshCcw, Send, Timer, ExternalLink, Ban, Eye, MousePointerClick } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Pestaña "Emails" del panel admin — infraestructura de correo:
 * estadísticas (enviados/pendientes/fallidos + open & click rate),
 * histórico con filtros, vista previa del HTML exacto, reenviar,
 * cancelar y envío del digest semanal de marketing.
 */

type EmailRow = {
  id: string;
  to: string;
  subject: string;
  template: string;
  category: string;
  status: string;
  provider: string;
  error: string | null;
  attempts: number;
  opens: number;
  clicks: number;
  sentAt: string | null;
  createdAt: string;
};

type EmailStatsDto = {
  byStatus: Record<string, number>;
  byTemplate: { template: string; sent: number; opens: number; clicks: number }[];
  totals: { sent: number; pending: number; failed: number; opens: number; clicks: number };
};

const TEMPLATE_LABEL: Record<string, string> = {
  welcome: "Bienvenida",
  order_received: "Reserva recibida",
  payment_instructions: "Instrucciones de pago",
  payment_confirmed: "Pago confirmado",
  payment_rejected: "Pago rechazado",
  order_in_production: "En preparación",
  order_ready: "Listo para recoger",
  order_delivered: "Entregado (+ reseña)",
  newsletter_welcome: "Boletín: confirmación",
  newsletter_weekly: "Boletín: digest semanal",
  abandoned_cart: "Carrito abandonado",
  password_reset: "Restablecer contraseña",
  arco_request: "Solicitud ARCO",
  comprobante_received: "Comprobante recibido",
  account_cancelled: "Cuenta cancelada",
};

const STATUS_STYLE: Record<string, string> = {
  sent: "bg-success-soft text-success border-success-line",
  pending: "bg-gold-tint text-gold-deep border-gold-line",
  failed: "bg-destructive/10 text-destructive border-destructive/30",
  cancelled: "bg-muted text-muted-foreground border-border",
};

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-MX", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

export function AdminEmailsTab({ canUpdate }: { canUpdate: boolean }) {
  const [rows, setRows] = useState<EmailRow[] | null>(null);
  const [stats, setStats] = useState<EmailStatsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [templateFilter, setTemplateFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (templateFilter) params.set("template", templateFilter);
      if (toFilter) params.set("to", toFilter);
      const res = await apiFetch(`/api/admin/emails?${params.toString()}`);
      const data = (await res.json()) as { ok?: boolean; stats?: EmailStatsDto; messages?: EmailRow[] };
      if (data.ok && data.messages) {
        setRows(data.messages);
        setStats(data.stats ?? null);
      } else {
        setRows([]);
      }
    } catch {
      toast.error("No se pudo cargar el histórico de emails");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, templateFilter, toFilter]);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const act = async (action: "resend" | "cancel", id: string) => {
    if (!canUpdate) return;
    setBusyId(id);
    try {
      const res = await apiFetch("/api/admin/emails", { method: "POST", body: { action, id } });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (data.ok) {
        toast.success(data.message ?? "Hecho");
        await load();
      } else {
        toast.error(data.error ?? "No se pudo completar");
      }
    } catch {
      toast.error("Error de red");
    } finally {
      setBusyId(null);
    }
  };

  const sendDigest = async () => {
    if (!canUpdate) return;
    setDigestBusy(true);
    try {
      const res = await apiFetch("/api/admin/emails", { method: "POST", body: { action: "send-digest" } });
      const data = (await res.json()) as { ok?: boolean; queued?: number; message?: string; error?: string };
      if (data.ok) toast.success(data.message ?? "Digest encolado");
      else toast.error(data.error ?? "No se pudo encolar el digest");
      await load();
    } catch {
      toast.error("Error de red");
    } finally {
      setDigestBusy(false);
    }
  };

  const totalSent = stats?.totals.sent ?? 0;
  const openRate = totalSent > 0 && stats ? Math.round((stats.totals.opens / totalSent) * 100) : 0;
  const clickRate = totalSent > 0 && stats ? Math.round((stats.totals.clicks / totalSent) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Enviados" value={String(totalSent)} />
        <StatCard label="En cola" value={String(stats?.totals.pending ?? 0)} hint="con reintentos" />
        <StatCard label="Fallidos" value={String(stats?.totals.failed ?? 0)} tone={stats && stats.totals.failed > 0 ? "danger" : undefined} />
        <StatCard label="Open rate" value={`${openRate}%`} hint="pixel de apertura" />
        <StatCard label="Click rate" value={`${clickRate}%`} hint="clics rastreados" />
      </div>

      {/* Filtros + digest */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[140px] flex-1">
          <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-ink/70">Estado</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="focusable h-10 w-full rounded-full border border-ink/15 bg-white px-3.5 text-[12px] text-ink"
          >
            <option value="">Todos</option>
            <option value="sent">Enviados</option>
            <option value="pending">En cola</option>
            <option value="failed">Fallidos</option>
            <option value="cancelled">Cancelados</option>
          </select>
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-ink/70">Plantilla</label>
          <select
            value={templateFilter}
            onChange={(e) => setTemplateFilter(e.target.value)}
            className="focusable h-10 w-full rounded-full border border-ink/15 bg-white px-3.5 text-[12px] text-ink"
          >
            <option value="">Todas</option>
            {Object.entries(TEMPLATE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-ink/70">Destinatario</label>
          <input
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
            placeholder="correo@cliente.com"
            className="focusable h-10 w-full rounded-full border border-ink/15 bg-white px-3.5 text-[12px] text-ink"
          />
        </div>
        {canUpdate ? (
          <button
            onClick={sendDigest}
            disabled={digestBusy}
            className="focusable inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[12px] font-semibold text-pearl disabled:opacity-60"
          >
            {digestBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Digest semanal
          </button>
        ) : null}
      </div>

      {/* Lista */}
      {loading && !rows ? (
        <div className="flex items-center gap-2 p-8 text-[12.5px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando histórico…
        </div>
      ) : !rows || rows.length === 0 ? (
        <div className="rounded-2xl border border-ink/8 bg-white/80 p-10 text-center">
          <MailCheck className="mx-auto h-7 w-7 text-gold-deep" />
          <p className="mt-3 font-serif text-lg italic text-ink">Sin emails en el histórico</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Los envíos (bienvenida, pagos, estados, boletín) aparecen aquí con su estado y métricas.
          </p>
        </div>
      ) : (
        <div className="fu-scroll max-h-[34rem] overflow-auto rounded-2xl border border-ink/8 bg-white/85">
          {/* AUDITORÍA A2 — overflow-x en móvil: la tabla de 6 columnas
           * se desplaza dentro del contenedor, nunca a nivel de página. */}
          <table className="w-full min-w-[560px] text-left text-[12px]">
            <thead className="sticky top-0 bg-white/95 text-[10px] uppercase tracking-wide text-ink/60 backdrop-blur">
              <tr>
                <th className="px-4 py-3">Destinatario / asunto</th>
                <th className="px-2 py-3">Plantilla</th>
                <th className="px-2 py-3">Estado</th>
                <th className="px-2 py-3">Métricas</th>
                <th className="px-2 py-3">Fecha</th>
                <th className="px-2 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-ink/6 align-middle hover:bg-pearl/40">
                  <td className="max-w-[260px] px-4 py-3">
                    <p className="truncate font-medium text-ink">{m.subject}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{m.to}</p>
                  </td>
                  <td className="px-2 py-3">
                    <span className={cn(
                      "inline-block rounded-full border px-2 py-0.5 text-[10px]",
                      m.category === "marketing"
                        ? "bg-gold-tint text-gold-deep border-gold-line"
                        : "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]"
                    )}>
                      {TEMPLATE_LABEL[m.template] ?? m.template}
                    </span>
                  </td>
                  <td className="px-2 py-3">
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[10px]", STATUS_STYLE[m.status] ?? "")}>
                      {m.status === "sent" ? "enviado" : m.status === "pending" ? `en cola (${m.attempts})` : m.status === "failed" ? "fallido" : "cancelado"}
                    </span>
                    {m.error ? (
                      <p className="mt-1 max-w-[180px] truncate text-[10px] text-destructive" title={m.error}>{m.error}</p>
                    ) : null}
                    {m.status === "sent" ? (
                      <p className="text-[10px] text-muted-foreground">vía {m.provider}</p>
                    ) : null}
                  </td>
                  <td className="px-2 py-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" /> {m.opens}</span>
                    <span className="ml-2 inline-flex items-center gap-1"><MousePointerClick className="h-3 w-3" /> {m.clicks}</span>
                  </td>
                  <td className="px-2 py-3 text-[11px] text-muted-foreground">
                    {fmtDate(m.sentAt ?? m.createdAt)}
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <a
                        href={`/api/admin/emails/preview?id=${m.id}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="focusable inline-flex h-8 w-8 items-center justify-center rounded-full border border-ink/12 bg-white text-ink hover:border-gold"
                        aria-label="Ver el HTML enviado"
                        title="Ver el HTML enviado"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      {canUpdate && m.status !== "pending" && m.status !== "cancelled" ? (
                        <button
                          onClick={() => act("resend", m.id)}
                          disabled={busyId === m.id}
                          className="focusable inline-flex h-8 w-8 items-center justify-center rounded-full border border-ink/12 bg-white text-ink hover:border-gold disabled:opacity-50"
                          aria-label="Reenviar este email"
                          title="Reenviar"
                        >
                          {busyId === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
                        </button>
                      ) : null}
                      {canUpdate && m.status === "pending" ? (
                        <button
                          onClick={() => act("cancel", m.id)}
                          disabled={busyId === m.id}
                          className="focusable inline-flex h-8 w-8 items-center justify-center rounded-full border border-destructive/25 bg-white text-destructive hover:border-destructive disabled:opacity-50"
                          aria-label="Cancelar el envío pendiente"
                          title="Cancelar envío"
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
        <Timer className="h-3.5 w-3.5" />
        La cola reintenta automáticamente (1 min → 5 min → 30 min → 2 h, máx. 5). El proveedor
        transaccional es Resend; el marketing va por Brevo. Sin credenciales, los emails se marcan
        enviados en modo desarrollo y se pueden reenviar cuando se configuren.
      </p>
    </div>
  );
}

function StatCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "danger" }) {
  return (
    <div className={cn(
      "rounded-2xl border bg-white/85 p-4",
      tone === "danger" ? "border-destructive/30 bg-destructive/5" : "border-ink/8"
    )}>
      <div className="flex items-center gap-2">
        {tone === "danger" ? <MailX className="h-3.5 w-3.5 text-destructive" /> : <MailCheck className="h-3.5 w-3.5 text-gold-deep" />}
        <p className="text-[11px] font-medium text-ink/75">{label}</p>
      </div>
      <p className="mt-2 font-serif text-2xl font-semibold text-gold-gradient">{value}</p>
      {hint ? <p className="mt-0.5 text-[10.5px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
