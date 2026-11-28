"use client";

import { motion } from "framer-motion";
import {
  BadgeDollarSign,
  Ban,
  Banknote,
  CheckCircle2,
  CircleDashed,
  Clock,
  Loader2,
  Mail,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { formatMXN } from "@/lib/types";
import { STATUS_FLOW, STATUS_LABEL, STATUS_STYLE } from "@/lib/order-status";
import { AdminCatalogTab } from "./admin-catalog";
import { AdminConfigTab } from "./admin-settings-editors";
import { AdminHomeTab } from "./admin-homepage";
import { AdminBannersTab } from "./admin-banners";
import { AdminEmailsTab } from "./admin-emails";
import { AdminAuditTab } from "./admin-audit";
import { AdminSecurityTab } from "./admin-security";
import { AdminPrivacyTab } from "./admin-privacy";
import { AdminPaymentsTab } from "./admin-payments";

/* ---------- Tipos ---------- */

export type AdminOrder = {
  id: string;
  reference: string;
  customer: string;
  phone: string;
  email: string | null;
  items: { name: string; sizeLabel: string; price: number; qty: number }[];
  total: number;
  status: string;
  paymentMethod: string;
  paymentConfirmed: boolean;
  createdAt: string;
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  blockedAt?: string | null;
  blockedReason?: string | null;
  createdAt: string;
};

export type AdminSubscriber = {
  id: string;
  name: string;
  email: string;
  source: string;
  createdAt: string;
};

export type PermissionMap = Record<string, string[]>;

export type Overview = {
  stats: Partial<{
    orders: number;
    revenue: number;
    clients: number;
    subscribers: number;
    pending: number;
    paymentsPending: number;
    products: number;
    activeProducts: number;
  }>;
  orders?: AdminOrder[];
  users?: AdminUser[];
  subscribers?: AdminSubscriber[];
};

export type AdminTab =
  | "resumen"
  | "pagos"
  | "productos"
  | "clientes"
  | "inicio"
  | "banners"
  | "emails"
  | "config"
  | "privacidad"
  | "auditoria"
  | "seguridad";

const EASE = [0.22, 1, 0.36, 1] as const;

/* Pestañas con el permiso que las HABILITA: sin permiso, la pestaña
   se OCULTA (criterio RBAC: nunca se deshabilita). */
const TAB_PERMISSIONS: {
  id: AdminTab;
  label: string;
  needs?: { resource: string; action: string }[];
}[] = [
  { id: "resumen", label: "Resumen", needs: [{ resource: "orders", action: "read" }, { resource: "subscribers", action: "read" }] },
  { id: "pagos", label: "Pagos", needs: [{ resource: "orders", action: "read" }] },
  { id: "productos", label: "Productos", needs: [{ resource: "products", action: "read" }] },
  { id: "clientes", label: "Clientes", needs: [{ resource: "users", action: "read" }] },
  { id: "inicio", label: "Editor del inicio", needs: [{ resource: "settings", action: "read" }] },
  { id: "banners", label: "Banners", needs: [{ resource: "settings", action: "read" }] },
  { id: "emails", label: "Emails", needs: [{ resource: "subscribers", action: "read" }] },
  { id: "config", label: "Configuración", needs: [{ resource: "settings", action: "read" }] },
  { id: "privacidad", label: "Privacidad", needs: [{ resource: "users", action: "read" }] },
  { id: "auditoria", label: "Auditoría", needs: [{ resource: "audit_logs", action: "read" }] },
  { id: "seguridad", label: "Seguridad" }, // personal: siempre visible
];

/* ---------- Componente raíz ---------- */

export function AdminPanel({
  adminName,
  adminEmail,
  adminTotpEnabled = true,
  roles = [],
  permissions = {},
  initialTab,
  onLogout,
}: {
  adminName: string;
  adminEmail?: string;
  adminTotpEnabled?: boolean;
  roles?: string[];
  permissions?: PermissionMap;
  initialTab?: AdminTab;
  onLogout?: () => void;
}) {
  const can = useCallback(
    (resource: string, action: string) =>
      permissions[resource]?.includes(action) ?? false,
    [permissions]
  );
  const isSuperadmin = roles.includes("superadmin");

  const visibleTabs = TAB_PERMISSIONS.filter(
    (t) => !t.needs || t.needs.some((n) => can(n.resource, n.action))
  );

  const [tab, setTab] = useState<AdminTab>(() => {
    if (initialTab && visibleTabs.some((t) => t.id === initialTab)) {
      return initialTab;
    }
    return visibleTabs[0]?.id ?? "seguridad";
  });
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingRef, setSavingRef] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch("/api/admin/overview");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al cargar el panel");
      }
      setData(json as Overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar el panel");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const changeStatus = async (reference: string, status: string) => {
    setSavingRef(reference);
    try {
      const res = await apiFetch("/api/admin/orders", {
        method: "PATCH",
        body: { reference, status },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al actualizar");
      }
      toast.success(`${reference} → ${STATUS_LABEL[status] ?? status}`);
      setData((prev) =>
        prev
          ? {
              ...prev,
              orders: prev.orders?.map((o) =>
                o.reference === reference ? { ...o, status } : o
              ),
              stats: {
                ...prev.stats,
                pending:
                  status === "POR_ENCARGO"
                    ? (prev.stats.pending ?? 0) + 1
                    : prev.orders?.find(
                          (o) =>
                            o.reference === reference &&
                            o.status === "POR_ENCARGO"
                        )
                      ? Math.max(0, (prev.stats.pending ?? 0) - 1)
                      : prev.stats.pending,
              },
            }
          : prev
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar");
    } finally {
      setSavingRef(null);
    }
  };

  const togglePayment = async (reference: string, confirmed: boolean) => {
    setSavingRef(reference);
    try {
      const res = await apiFetch("/api/admin/orders", {
        method: "PATCH",
        body: { reference, paymentConfirmed: confirmed },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al actualizar");
      }
      toast.success(
        confirmed ? "Pago validado correctamente" : "Pago marcado como pendiente"
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              orders: prev.orders?.map((o) =>
                o.reference === reference
                  ? { ...o, paymentConfirmed: confirmed }
                  : o
              ),
            }
          : prev
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar");
    } finally {
      setSavingRef(null);
    }
  };

  if (loading) {
    return (
      <div className="mt-10 flex min-h-[280px] items-center justify-center rounded-[2rem] border border-ink/8 bg-white/85">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-gold-deep" />
          <p className="kicker text-[9px] text-muted-foreground">
            Cargando panel de administración…
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mt-10 rounded-[2rem] border border-destructive/25 bg-destructive/5 p-8 text-center">
        <p className="font-serif text-xl italic text-ink">
          No se pudo cargar el panel
        </p>
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">{error}</p>
        <button
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="focusable mt-5 inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-6 text-[13px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
        >
          <RefreshCw className="h-4 w-4" /> Reintentar
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
      className="mt-10 space-y-8"
    >
      {/* Encabezado del panel */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker text-[9px] text-gold-deep">
            Panel de administración ·{" "}
            {roles.length > 0 ? roles.join(" · ") : "equipo"}
          </p>
          <h2 className="mt-2 font-serif text-2xl font-semibold text-ink md:text-3xl">
            Todo el <em className="text-gold-gradient not-italic">negocio</em>,{" "}
            a la vista
          </h2>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            Gestiona encargos, productos, contenido y configuración de{" "}
            {adminName}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperadmin && can("users", "update") && (
            <a
              href="/admin/usuarios"
              className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-transparent bg-ink px-5 text-[13px] font-medium text-pearl transition-opacity hover:opacity-85"
            >
              <ShieldCheck className="h-4 w-4" /> Gestión de roles
            </a>
          )}
          {onLogout && (
            <button
              onClick={onLogout}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-5 text-[13px] font-medium text-ink transition-colors hover:border-destructive hover:text-destructive"
            >
              Cerrar sesión
            </button>
          )}
          <button
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-5 text-[13px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
          >
            <RefreshCw className="h-4 w-4" /> Actualizar
          </button>
        </div>
      </div>

      {/* Pestañas — solo las permitidas (AUDITORÍA A6: aria-controls + tabpanel) */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`admin-tab-${t.id}`}
            aria-controls="admin-tabpanel"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "focusable h-11 rounded-full border px-5 text-[13px] font-medium transition-all duration-300",
              tab === t.id
                ? "border-transparent bg-ink text-pearl shadow-[0_12px_26px_-12px_rgba(42,31,38,0.7)]"
                : "border-ink/15 bg-white text-ink/80 hover:border-gold hover:text-gold-deep"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Contenido de pestañas — un único tabpanel que cambia según la tab activa */}
      <div
        role="tabpanel"
        id="admin-tabpanel"
        aria-labelledby={`admin-tab-${tab}`}
      >
      {tab === "resumen" && (
        <ResumenTab
          data={data}
          canUpdateOrders={can("orders", "update")}
          savingRef={savingRef}
          changeStatus={changeStatus}
          togglePayment={togglePayment}
        />
      )}
      {tab === "pagos" && (
        <AdminPaymentsTab permissions={permissions} onChanged={load} />
      )}
      {tab === "productos" && <AdminCatalogTab permissions={permissions} onChanged={load} />}
      {tab === "clientes" && (
        <ClientesTab
          data={data}
          canCreate={can("users", "create")}
          canUpdate={can("users", "update")}
          canModerate={roles.includes("superadmin") || roles.includes("admin")}
          isSuperadmin={isSuperadmin}
          onChanged={load}
        />
      )}
      {tab === "inicio" && <AdminHomeTab canUpdate={can("settings", "update")} />}
      {tab === "banners" && <AdminBannersTab canUpdate={can("settings", "update")} />}
      {tab === "emails" && <AdminEmailsTab canUpdate={can("subscribers", "update")} />}
      {tab === "config" && <AdminConfigTab />}
      {tab === "privacidad" && <AdminPrivacyTab isSuperadmin={isSuperadmin} />}
      {tab === "auditoria" && <AdminAuditTab />}
      {tab === "seguridad" && (
        <AdminSecurityTab
          adminEmail={adminEmail ?? "admin@fuperfumes.com"}
          totpEnabled={adminTotpEnabled}
        />
      )}
      </div>
    </motion.div>
  );
}

/* ---------- Pestaña Resumen ---------- */

function ResumenTab({
  data,
  canUpdateOrders,
  savingRef,
  changeStatus,
  togglePayment,
}: {
  data: Overview;
  canUpdateOrders: boolean;
  savingRef: string | null;
  changeStatus: (reference: string, status: string) => Promise<void>;
  togglePayment: (reference: string, confirmed: boolean) => Promise<void>;
}) {
  const stats = data.stats;
  const showOrders = Array.isArray(data.orders);
  const showSubscribers = Array.isArray(data.subscribers);

  const metrics = (
    [
      showOrders && {
        icon: ShoppingBag,
        label: "Encargos totales",
        value: String(stats.orders ?? 0),
        hint: `${stats.pending ?? 0} pendientes de preparación`,
      },
      (stats.paymentsPending ?? 0) > 0 && {
        icon: Banknote,
        label: "Pagos por validar",
        value: String(stats.paymentsPending ?? 0),
        hint: "Comprobantes esperando decisión",
        href: "/admin/pagos",
      },
      showOrders && {
        icon: BadgeDollarSign,
        label: "Ingresos registrados",
        value: formatMXN(stats.revenue ?? 0),
        hint: "Suma de todos los encargos",
      },
      stats.products !== undefined && {
        icon: PackageCheck,
        label: "Productos",
        value: `${stats.activeProducts ?? 0}/${stats.products}`,
        hint: "Activos / totales",
      },
      showSubscribers && {
        icon: Mail,
        label: "Suscriptores",
        value: String(stats.subscribers ?? 0),
        hint: "Boletín de F&U",
      },
    ].filter(Boolean) as {
      icon: typeof ShoppingBag;
      label: string;
      value: string;
      hint: string;
      href?: string;
    }[]
  );

  return (
    <div className="space-y-8">
      {/* Métricas */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {metrics.map((m, i) => {
          const inner = (
            <>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-gradient/90">
                <m.icon className="h-4 w-4 text-ink" />
              </span>
              <p className="mt-4 font-serif text-3xl font-semibold text-gold-gradient">
                {m.value}
              </p>
              <p className="mt-1 text-[12px] font-medium text-ink/80">{m.label}</p>
              <p className="mt-0.5 text-[10.5px] text-muted-foreground">{m.hint}</p>
            </>
          );
          return (
            <motion.div
              key={m.label}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: i * 0.08, ease: EASE }}
              className="rounded-[1.5rem] border border-ink/8 bg-white/85 p-5 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur"
            >
              {m.href ? (
                <a
                  href={m.href}
                  className="focusable block rounded-[1.5rem] transition-opacity hover:opacity-80"
                  aria-label={`${m.label} — abrir panel de pagos`}
                >
                  {inner}
                </a>
              ) : (
                inner
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Encargos — solo con orders:read */}
      {showOrders && (
        <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker text-[9px] text-muted-foreground">
                Gestión de encargos
              </p>
              <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
                Pedidos por encargo
              </h3>
            </div>
            <PackageCheck className="h-5 w-5 text-gold-deep" />
          </div>

          {data.orders!.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <Clock className="h-8 w-8 text-gold-deep/60" />
              <p className="mt-3 font-serif text-lg italic text-ink">
                Aún no hay encargos registrados
              </p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Cuando un cliente reserve una fragancia, aparecerá aquí.
              </p>
            </div>
          ) : (
            <div className="fu-scroll mt-5 max-h-[560px] space-y-4 overflow-y-auto pr-1">
              {data.orders!.map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-4 transition-colors hover:border-gold/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p className="font-mono text-[12px] font-semibold tracking-[0.16em] text-gold-deep">
                        {o.reference}
                      </p>
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[10px] font-medium",
                          STATUS_STYLE[o.status] ?? STATUS_STYLE.POR_ENCARGO
                        )}
                      >
                        {STATUS_LABEL[o.status] ?? o.status}
                      </span>
                      {/* Forma de pago + validación */}
                      {o.paymentMethod !== "POR_CONFIRMAR" && (
                        <span className="rounded-full border border-ink/12 bg-white px-2.5 py-0.5 text-[10px] font-medium text-ink/70">
                          {o.paymentMethod}
                        </span>
                      )}
                      {o.paymentConfirmed ? (
                        <span className="flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[10px] font-semibold text-success">
                          <CheckCircle2 className="h-3 w-3" /> Pago validado
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 rounded-full border border-gold-line bg-gold-tint px-2.5 py-0.5 text-[10px] font-medium text-gold-deep">
                          <CircleDashed className="h-3 w-3" /> Pago pendiente
                        </span>
                      )}
                    </div>
                    {/* Controles SOLO con orders:update — ocultos, nunca
                        deshabilitados, para actores de solo lectura */}
                    {canUpdateOrders && (
                      <div className="flex items-center gap-2">
                        {savingRef === o.reference && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />
                        )}
                        <button
                          onClick={() => togglePayment(o.reference, !o.paymentConfirmed)}
                          disabled={savingRef === o.reference}
                          className={cn(
                            "focusable inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[11.5px] font-semibold transition-all duration-300 disabled:opacity-60",
                            o.paymentConfirmed
                              ? "border-ink/15 bg-white text-ink/70 hover:border-ink/40"
                              : "border-transparent bg-gold-gradient text-ink shadow-[0_10px_20px_-10px_rgba(184,153,104,0.8)] hover:scale-[1.03]"
                          )}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {o.paymentConfirmed ? "Quitar validación" : "Validar pago"}
                        </button>
                        <select
                          value={o.status}
                          disabled={savingRef === o.reference}
                          onChange={(e) => changeStatus(o.reference, e.target.value)}
                          aria-label={`Estado del pedido ${o.reference}`}
                          className="focusable h-9 cursor-pointer rounded-full border border-ink/15 bg-white px-3 text-[12px] font-medium text-ink"
                        >
                          <option value="POR_ENCARGO">{STATUS_LABEL.POR_ENCARGO}</option>
                          {STATUS_FLOW.map((k) => (
                            <option key={k} value={k}>
                              {STATUS_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
                    <span className="font-medium text-ink/85">{o.customer}</span>
                    <span className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3" /> {o.phone}
                    </span>
                    {o.email && (
                      <span className="flex items-center gap-1.5">
                        <Mail className="h-3 w-3" /> {o.email}
                      </span>
                    )}
                    <span>
                      {new Date(o.createdAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-1 border-t border-ink/8 pt-2.5">
                    {o.items.map((it, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-[12px] text-ink/75"
                      >
                        <span>
                          {it.name}{" "}
                          <span className="text-muted-foreground">
                            · {it.sizeLabel} × {it.qty}
                          </span>
                        </span>
                        <span>
                          {formatMXN(it.price * it.qty)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-1 text-[12.5px] font-semibold text-ink">
                      <span>Total</span>
                      <span className="text-gold-deep">
                        {formatMXN(o.total)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Suscriptores — solo con subscribers:read */}
      {showSubscribers && (
        <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker text-[9px] text-muted-foreground">
                Boletín de F&U
              </p>
              <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
                Suscriptores
              </h3>
            </div>
            <Mail className="h-5 w-5 text-gold-deep" />
          </div>
          <div className="fu-scroll mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
            {data.subscribers!.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-muted-foreground">
                Todavía no hay suscriptores al boletín.
              </p>
            ) : (
              data.subscribers!.map((sn) => (
                <div
                  key={sn.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-ink">
                      {sn.name}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {sn.email}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {new Date(sn.createdAt).toLocaleDateString("es-MX", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------- Pestaña Clientes (gestión de clientes RBAC) ---------- */

const ROLE_LABEL: Record<string, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  EDITOR: "Editor",
  FINANCE: "Finanzas",
  SUPPORT: "Soporte",
  CLIENTE: "Cliente",
};

function ClientesTab({
  data,
  canCreate,
  canUpdate,
  canModerate,
  isSuperadmin,
  onChanged,
}: {
  data: Overview;
  canCreate: boolean;
  canUpdate: boolean;
  canModerate: boolean;
  isSuperadmin: boolean;
  onChanged: () => void;
}) {
  const users = data.users ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [saving, setSaving] = useState(false);

  const toggleBlock = async (userId: string, email: string, blocked: boolean) => {
    const reason = blocked
      ? window.prompt(`Motivo del bloqueo de ${email}:`, "Usuario problemático (moderación)")
      : null;
    if (blocked && reason === null) return; // cancelado
    setSaving(true);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "PATCH",
        body: blocked
          ? { userId, blocked: true, blockReason: reason ?? undefined }
          : { userId, blocked: false },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(blocked ? "Usuario bloqueado" : "Usuario desbloqueado");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (userId: string) => {
    setSaving(true);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "PATCH",
        body: { userId, name: editName, phone: editPhone || null },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al actualizar");
      }
      toast.success("Cliente actualizado");
      setEditingId(null);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar");
    } finally {
      setSaving(false);
    }
  };

  const createClient = async () => {
    setSaving(true);
    try {
      const res = await apiFetch("/api/admin/users", {
        method: "POST",
        body: {
          name: form.name,
          email: form.email,
          phone: form.phone || null,
          password: form.password,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al crear");
      }
      toast.success("Cliente creado");
      setForm({ name: "", email: "", phone: "", password: "" });
      setShowCreate(false);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al crear");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="kicker text-[9px] text-muted-foreground">Círculo F&U</p>
          <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
            Clientes registrados
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {isSuperadmin && canUpdate && (
            <a
              href="/admin/usuarios"
              className="focusable inline-flex h-10 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
            >
              <ShieldCheck className="h-4 w-4" /> Roles
            </a>
          )}
          {canCreate && (
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="focusable inline-flex h-10 items-center gap-1.5 rounded-full border border-transparent bg-gold-gradient px-4 text-[12px] font-semibold text-ink transition-transform hover:scale-[1.03]"
            >
              {showCreate ? <X className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {showCreate ? "Cancelar" : "Nuevo cliente"}
            </button>
          )}
          <Users className="h-5 w-5 text-gold-deep" />
        </div>
      </div>

      {canCreate && showCreate && (
        <div className="mt-4 grid gap-3 rounded-2xl border border-gold/30 bg-pearl-deep/40 p-4 sm:grid-cols-2">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nombre completo"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="Correo electrónico"
            type="email"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Teléfono (opcional)"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Contraseña temporal (12+, símbolos)"
            type="text"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <div className="sm:col-span-2">
            <button
              onClick={createClient}
              disabled={saving}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Crear cliente
            </button>
            <p className="mt-2 text-[11px] text-muted-foreground">
              La contraseña temporal debe cumplir la política (12+ caracteres,
              mayúscula, número y símbolo). El cliente la cambia desde su cuenta.
            </p>
          </div>
        </div>
      )}

      <div className="fu-scroll mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
        {users.map((u) => (
          <div
            key={u.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-2.5"
          >
            {editingId === u.id ? (
              <div className="flex w-full flex-wrap items-center gap-2">
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="focusable h-10 min-w-40 flex-1 rounded-lg border border-ink/15 bg-white px-3 text-[12.5px] text-ink"
                  aria-label="Nombre del cliente"
                />
                <input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="focusable h-10 w-40 rounded-lg border border-ink/15 bg-white px-3 text-[12.5px] text-ink"
                  aria-label="Teléfono del cliente"
                />
                <button
                  onClick={() => saveEdit(u.id)}
                  disabled={saving}
                  className="focusable h-10 rounded-full bg-ink px-4 text-[12px] font-semibold text-pearl disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar"}
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  className="focusable h-10 rounded-full border border-ink/15 bg-white px-4 text-[12px] text-ink"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <>
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-ink">
                    {u.name}
                    {u.role !== "CLIENTE" && (
                      <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-pearl">
                        {ROLE_LABEL[u.role] ?? u.role}
                      </span>
                    )}
                    {u.blockedAt && (
                      <span className="ml-2 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-destructive">
                        Bloqueado
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {u.email}
                    {u.phone ? ` · ${u.phone}` : ""}
                    {u.blockedAt && u.blockedReason ? ` · ${u.blockedReason}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canModerate && (
                    <button
                      onClick={() => toggleBlock(u.id, u.email, !u.blockedAt)}
                      aria-label={u.blockedAt ? `Desbloquear a ${u.name}` : `Bloquear a ${u.name}`}
                      className={cn(
                        "focusable inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-colors",
                        u.blockedAt
                          ? "border-ink/15 bg-white text-ink/70 hover:border-gold hover:text-gold-deep"
                          : "border-destructive/40 bg-white text-destructive hover:bg-destructive hover:text-white"
                      )}
                    >
                      {u.blockedAt ? <ShieldCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                      {u.blockedAt ? "Desbloquear" : "Bloquear"}
                    </button>
                  )}
                  {canUpdate && (
                    <button
                      onClick={() => {
                        setEditingId(u.id);
                        setEditName(u.name);
                        setEditPhone(u.phone ?? "");
                      }}
                      aria-label={`Editar a ${u.name}`}
                      className="focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/15 bg-white text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {new Date(u.createdAt).toLocaleDateString("es-MX", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
