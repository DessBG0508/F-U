"use client";

import { Loader2, ScrollText, Search, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Pestaña "Auditoría" del panel admin: bitácora de seguridad con filtros
 * por usuario, acción y rango de fechas (criterio SECURITY.md).
 */

type AuditRow = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  resource: string | null;
  details: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

const ACTION_LABEL: Record<string, string> = {
  "auth.login": "Inicio de sesión",
  "auth.login_failed": "Login fallido",
  "auth.register": "Registro de cuenta",
  "auth.logout": "Cierre de sesión",
  "auth.2fa_enrolled": "2FA activada",
  "auth.password_changed": "Contraseña cambiada",
  "auth.password_change_failed": "Cambio de contraseña fallido",
  "admin.order_updated": "Pedido actualizado",
  "admin.product_created": "Producto creado",
  "admin.product_updated": "Producto actualizado",
  "admin.product_deleted": "Producto eliminado",
  "admin.settings_updated": "Configuración guardada",
  "admin.user_created": "Usuario creado",
  "admin.user_updated": "Usuario actualizado",
  "admin.user_deleted": "Usuario eliminado",
  "admin.roles_assigned": "Roles asignados/revocados",
  "rbac.access_denied": "ACCESO DENEGADO",
};

const ACTION_STYLE: Record<string, string> = {
  "auth.login_failed": "bg-destructive/10 text-destructive border-destructive/30",
  "rbac.access_denied": "bg-destructive/10 text-destructive border-destructive/30",
  "admin.user_deleted": "bg-destructive/10 text-destructive border-destructive/30",
  "admin.order_updated": "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]",
  "admin.product_created": "bg-success-soft text-success border-success-line",
  "admin.product_deleted": "bg-destructive/10 text-destructive border-destructive/30",
  "admin.product_updated": "bg-gold-tint text-gold-deep border-gold-line",
  "admin.roles_assigned": "bg-success-soft text-success border-success-line",
  "admin.user_created": "bg-success-soft text-success border-success-line",
};

const ACTIONS = Object.keys(ACTION_LABEL);

const inputCls =
  "focusable h-10 w-full rounded-full border border-ink/15 bg-white px-3.5 text-[12px] text-ink placeholder:text-muted-foreground/70 focus:border-gold";

export function AdminAuditTab() {
  const [logs, setLogs] = useState<AuditRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async (filters: {
    userEmail?: string;
    action?: string;
    from?: string;
    to?: string;
  }) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v && v.trim()) params.set(k, v.trim());
      });
      const res = await apiFetch(`/api/admin/audit?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Error al cargar la bitácora");
      }
      setLogs(data.logs as AuditRow[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar");
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask: el setState síncrono de `load` (loading=true)
    // dispara cascada de renders — react-hooks/set-state-in-effect.
    void Promise.resolve().then(() => load({}));
  }, [load]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    load({ userEmail, action, from, to });
  };

  const reset = () => {
    setUserEmail("");
    setAction("");
    setFrom("");
    setTo("");
    load({});
  };

  return (
    <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
      <div className="flex items-center justify-between">
        <div>
          <p className="kicker text-[9px] text-muted-foreground">
            Bitácora de seguridad
          </p>
          <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
            Auditoría de acciones
          </h3>
        </div>
        <ScrollText className="h-5 w-5 text-gold-deep" />
      </div>

      {/* Filtros */}
      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input
          value={userEmail}
          onChange={(e) => setUserEmail(e.target.value)}
          placeholder="Correo de usuario"
          aria-label="Filtrar por correo de usuario"
          className={inputCls}
        />
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          aria-label="Filtrar por acción"
          className={cn(inputCls, "cursor-pointer")}
        >
          <option value="">Todas las acciones</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {ACTION_LABEL[a] ?? a}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          aria-label="Desde"
          className={cn(inputCls, "cursor-pointer")}
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          aria-label="Hasta"
          className={cn(inputCls, "cursor-pointer")}
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="focusable inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[12px] font-semibold text-pearl transition-transform hover:scale-[1.02] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Filtrar
          </button>
          <button
            type="button"
            onClick={reset}
            aria-label="Limpiar filtros"
            className="focusable inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink/15 bg-white text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Resultados */}
      <div className="fu-scroll mt-5 max-h-[520px] overflow-y-auto pr-1">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
          </div>
        ) : !logs || logs.length === 0 ? (
          <p className="py-10 text-center text-[12.5px] text-muted-foreground">
            No hay eventos registrados con esos filtros.
          </p>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                      ACTION_STYLE[log.action] ??
                        "border-ink/15 bg-white text-ink/70"
                    )}
                  >
                    {ACTION_LABEL[log.action] ?? log.action}
                  </span>
                  <span className="text-[12px] font-medium text-ink">
                    {log.userEmail ?? "sistema"}
                  </span>
                  {log.resource && (
                    <span className="font-mono text-[10.5px] text-gold-deep">
                      {log.resource}
                    </span>
                  )}
                  <span className="ml-auto text-[10.5px] text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString("es-MX", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {log.ip ? ` · ${log.ip}` : ""}
                  </span>
                </div>
                {log.details !== null && log.details !== undefined && (
                  <p className="mt-1 truncate text-[10.5px] text-muted-foreground">
                    {typeof log.details === "string"
                      ? log.details
                      : JSON.stringify(log.details)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
