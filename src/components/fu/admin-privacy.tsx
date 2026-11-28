"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Copy,
  Download,
  Eraser,
  FileClock,
  Loader2,
  MailCheck,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Pestaña "Privacidad" del panel admin (RBAC: users:read):
 *  · Solicitudes ARCO (acceso/rectificación/cancelación/oposición) con
 *    estado y resolución — SLA 72 h visible.
 *  · Suscripciones pendientes de doble opt-in (enlace de confirmación
 *    copiable si el proveedor de correo no está configurado).
 *  · Lista de re-permission (24 meses sin actividad).
 *  · Purga de retención a demanda (superadmin).
 */

type PrivacyRequest = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  type: string;
  status: string;
  details: unknown;
  resolvedAt: string | null;
  createdAt: string;
};

type PendingConfirm = {
  id: string;
  name: string;
  email: string;
  confirmToken: string;
  createdAt: string;
};

type Payload = {
  requests: PrivacyRequest[];
  pendingConfirm: PendingConfirm[];
  rePermission: { email: string; name?: string }[];
  stats: Record<string, number>;
};

const TYPE_LABEL: Record<string, string> = {
  ACCESS: "Acceso",
  RECTIFY: "Rectificación",
  CANCEL: "Cancelación",
  OPPOSE: "Oposición",
};

const TYPE_STYLE: Record<string, string> = {
  ACCESS: "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]",
  RECTIFY: "bg-gold-tint text-gold-deep border-gold-line",
  CANCEL: "bg-destructive/10 text-destructive border-destructive/30",
  OPPOSE: "bg-success-soft text-success border-success-line",
};

export function AdminPrivacyTab({ isSuperadmin }: { isSuperadmin: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purging, setPurging] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/admin/privacy");
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      setData(json as Payload);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const resolve = async (id: string, status: "RESOLVED" | "REJECTED") => {
    setBusyId(id);
    try {
      const res = await apiFetch("/api/admin/privacy", {
        method: "POST",
        body: { id, status },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(status === "RESOLVED" ? "Solicitud resuelta" : "Solicitud rechazada");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setBusyId(null);
    }
  };

  const purge = async () => {
    if (
      !window.confirm(
        "¿Ejecutar la purga de retención ahora? Se eliminan logs > 2 años, pedidos > 7 años y se anonimizan cuentas canceladas hace > 90 días."
      )
    ) {
      return;
    }
    setPurging(true);
    try {
      const res = await apiFetch("/api/admin/privacy", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      const r = json.report;
      toast.success(
        `Purga completada: ${r.auditLogsDeleted} logs, ${r.revokedTokensDeleted} sesiones, ${r.ordersDeleted} pedidos, ${r.usersAnonymized.length} anonimizados`
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error en la purga");
    } finally {
      setPurging(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-[2rem] border border-ink/8 bg-white/85">
        <Loader2 className="h-6 w-6 animate-spin text-gold-deep" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Métricas */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Solicitudes ARCO", String(data!.stats.total)],
          ["Pendientes", String(data!.stats.pendientes)],
          ["Confirmación doble opt-in", String(data!.pendingConfirm.length)],
          ["Re-permission (24 m)", String(data!.rePermission.length)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-[1.5rem] border border-ink/8 bg-white/85 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur"
          >
            <p className="font-serif text-3xl font-semibold text-gold-gradient">{value}</p>
            <p className="mt-1 text-[12px] font-medium text-ink/80">{label}</p>
          </div>
        ))}
      </div>

      {/* Solicitudes ARCO */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="kicker text-[9px] text-muted-foreground">Derechos ARCO · LFPDPPP</p>
            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
              Solicitudes de privacidad
            </h3>
            <p className="mt-1 text-[11px] text-muted-foreground">
              SLA de respuesta: 72 horas (Art. 28). Las self-service ya quedan resueltas al instante.
            </p>
          </div>
          <FileClock className="h-5 w-5 text-gold-deep" />
        </div>

        {data!.requests.length === 0 ? (
          <p className="py-8 text-center text-[12.5px] text-muted-foreground">
            Todavía no hay solicitudes de privacidad registradas.
          </p>
        ) : (
          <div className="fu-scroll mt-5 max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {data!.requests.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-4 transition-colors hover:border-gold/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                        TYPE_STYLE[r.type] ?? "border-ink/15 bg-white text-ink/70"
                      )}
                    >
                      {TYPE_LABEL[r.type] ?? r.type}
                    </span>
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[10px] font-medium",
                        r.status === "PENDING"
                          ? "border-gold-line bg-gold-tint text-gold-deep"
                          : r.status === "REJECTED"
                            ? "border-destructive/30 bg-destructive/10 text-destructive"
                            : "border-success-line bg-success-soft text-success"
                      )}
                    >
                      {r.status}
                    </span>
                    <span className="text-[12px] font-medium text-ink">
                      {r.userEmail ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {busyId === r.id && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />
                    )}
                    {r.status === "PENDING" && (
                      <>
                        <button
                          onClick={() => resolve(r.id, "RESOLVED")}
                          className="focusable inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[11.5px] font-semibold text-pearl"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Resolver
                        </button>
                        <button
                          onClick={() => resolve(r.id, "REJECTED")}
                          className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-destructive/40 bg-white px-3.5 text-[11.5px] font-semibold text-destructive"
                        >
                          <X className="h-3.5 w-3.5" /> Rechazar
                        </button>
                      </>
                    )}
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString("es-MX", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
                {r.details != null && (
                  <p className="mt-2 truncate font-mono text-[10px] text-muted-foreground">
                    {typeof r.details === "string" ? r.details : JSON.stringify(r.details)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Doble opt-in pendiente */}
        <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker text-[9px] text-muted-foreground">
                Doble opt-in · boletín
              </p>
              <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
                Pendientes de confirmar
              </h3>
            </div>
            <MailCheck className="h-5 w-5 text-gold-deep" />
          </div>
          {data!.pendingConfirm.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">
              Sin suscripciones pendientes de confirmación.
            </p>
          ) : (
            <div className="fu-scroll mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
              {data!.pendingConfirm.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-ink">{p.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{p.email}</p>
                  </div>
                  <button
                    onClick={() => {
                      const url = `${window.location.origin}/api/newsletter/confirm?token=${p.confirmToken}`;
                      navigator.clipboard
                        .writeText(url)
                        .then(() => toast.success("Enlace de confirmación copiado"))
                        .catch(() => toast.error("No se pudo copiar"));
                    }}
                    aria-label={`Copiar enlace de confirmación para ${p.email}`}
                    className="focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/15 bg-white text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Re-permission + purga */}
        <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker text-[9px] text-muted-foreground">
                Retención · 24 meses
              </p>
              <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
                Re-permission del boletín
              </h3>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {"Suscriptores sin actividad > 24 meses: pedir consentimiento de nuevo antes de escribirles."}
              </p>
            </div>
            <Undo2 className="h-5 w-5 text-gold-deep" />
          </div>
          {data!.rePermission.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">
              Nadie requiere re-permission ahora mismo.
            </p>
          ) : (
            <div className="fu-scroll mt-4 max-h-48 space-y-2 overflow-y-auto pr-1">
              {data!.rePermission.map((s) => (
                <div
                  key={s.email}
                  className="rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-2.5 text-[12px] text-ink"
                >
                  {s.email}
                </div>
              ))}
            </div>
          )}

          {isSuperadmin && (
            <div className="mt-5 border-t border-ink/8 pt-4">
              <button
                onClick={purge}
                disabled={purging}
                className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-destructive/40 bg-white px-5 text-[12.5px] font-semibold text-destructive transition-colors hover:bg-destructive hover:text-white disabled:opacity-60"
              >
                {purging ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Eraser className="h-4 w-4" />
                )}
                Ejecutar purga de retención ahora
              </button>
              <p className="mt-2 text-[10.5px] text-muted-foreground">
                El cron semanal la ejecuta automáticamente y reporta en Auditoría
                (<span className="font-mono">privacy.retention_purge</span>).
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Descarga de datos — recordatorio de dónde la hace el titular */}
      <p className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
        <Download className="h-3.5 w-3.5 text-gold-deep" />
        El titular descarga sus datos (derecho de acceso) desde su cuenta
        <span className="font-mono"> /cuenta → Privacidad</span>.
      </p>
    </div>
  );
}
