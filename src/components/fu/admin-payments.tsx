"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  FileText,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatMXN } from "@/lib/types";
import { apiFetch } from "@/lib/api-client";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/order-status";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PermissionMap } from "./admin-panel";

/* ---------- Tipos ---------- */

export type AdminPayment = {
  id: string;
  orderId: string;
  methodId: string | null;
  amount: number;
  currency: string;
  reference: string;
  attempt: number;
  status: "pendiente" | "validado" | "rechazado";
  comprobanteName: string | null;
  comprobanteType: string | null;
  hasComprobante: boolean;
  expiresAt: string;
  validatedBy: string | null;
  validatedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  orderReference?: string;
  orderStatus?: string;
  customer?: string;
  email?: string | null;
  phone?: string;
  orderTotal?: number;
};

export type AdminPaymentMethod = {
  id: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  clabe: string;
  swift: string;
  instructions: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
};

const PAYMENT_STATUS_STYLE: Record<string, string> = {
  pendiente: "border-gold-line bg-gold-tint text-gold-deep",
  validado: "border-success-line bg-success-soft text-success",
  rechazado: "border-destructive/30 bg-destructive/10 text-destructive",
};

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pendiente: "Pendiente de validación",
  validado: "Validado",
  rechazado: "Rechazado",
};

const EASE = [0.22, 1, 0.36, 1] as const;

const inputCls =
  "focusable h-11 w-full rounded-full border border-ink/15 bg-white px-4 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold";

/* ============================================================
 * Pestaña Pagos — /admin/pagos
 *  1. Pagos pendientes de validación (comprobante + validar/rechazar)
 *  2. Histórico completo con el admin que resolvió cada pago
 *  3. Cuentas bancarias CRUD (resource settings)
 * ============================================================ */

export function AdminPaymentsTab({
  permissions,
  onChanged,
}: {
  permissions: PermissionMap;
  onChanged?: () => void;
}) {
  const can = (resource: string, action: string) =>
    permissions[resource]?.includes(action) ?? false;
  const canUpdate = can("orders", "update");
  const canReadSettings = can("settings", "read");

  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [filter, setFilter] = useState<"pendiente" | "all">("pendiente");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminPayment | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [preview, setPreview] = useState<{
    payment: AdminPayment;
    dataUrl: string;
    type: string | null;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(
        `/api/admin/payments?status=${filter === "pendiente" ? "pendiente" : "all"}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al cargar pagos");
      }
      setPayments(json.payments as AdminPayment[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar pagos");
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const openComprobante = async (payment: AdminPayment) => {
    setPreviewLoading(true);
    try {
      const res = await apiFetch(
        `/api/admin/payments?file=${encodeURIComponent(payment.id)}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok || !json.dataUrl) {
        throw new Error(json.error ?? "Sin comprobante");
      }
      setPreview({ payment, dataUrl: json.dataUrl, type: json.type });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo abrir");
    } finally {
      setPreviewLoading(false);
    }
  };

  const decide = async (
    payment: AdminPayment,
    action: "validate" | "reject",
    reason?: string
  ) => {
    setBusyId(payment.id);
    try {
      const res = await apiFetch("/api/admin/payments", {
        method: "POST",
        body: {
          paymentId: payment.id,
          action,
          ...(reason ? { reason } : {}),
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo procesar el pago");
      }
      toast.success(
        action === "validate"
          ? `Pago ${payment.reference} validado — pedido en pago_confirmado`
          : `Pago ${payment.reference} rechazado · cliente notificado`
      );
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo procesar");
    } finally {
      setBusyId(null);
      setRejectTarget(null);
      setRejectReason("");
    }
  };

  const pendingCount =
    payments?.filter((p) => p.status === "pendiente").length ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="space-y-8"
    >
      {/* Sección de validación */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="kicker text-[9px] text-muted-foreground">
              Validación manual · transferencias
            </p>
            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
              Pagos por validar
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFilter(filter === "pendiente" ? "all" : "pendiente")}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
            >
              {filter === "pendiente" ? "Ver histórico completo" : "Solo pendientes"}
            </button>
            <button
              onClick={() => load()}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-4 text-[12.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
              aria-label="Actualizar pagos"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
          </div>
        ) : !payments || payments.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-success" />
            <p className="mt-3 font-serif text-lg italic text-ink">
              {filter === "pendiente"
                ? "No hay pagos pendientes de validación"
                : "Todavía no hay pagos registrados"}
            </p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Cuando un cliente suba su comprobante aparecerá aquí con el
              detalle del pedido.
            </p>
          </div>
        ) : (
          <div className="fu-scroll mt-5 max-h-[600px] space-y-4 overflow-y-auto pr-1">
            {payments.map((p) => (
              <PaymentCard
                key={p.id}
                payment={p}
                canUpdate={canUpdate}
                busy={busyId === p.id}
                previewLoading={previewLoading && preview?.payment.id === p.id}
                onValidate={() => decide(p, "validate")}
                onReject={() => {
                  setRejectTarget(p);
                  setRejectReason("");
                }}
                onOpenComprobante={() => openComprobante(p)}
              />
            ))}
          </div>
        )}

        {filter === "pendiente" && pendingCount > 0 && (
          <p className="mt-3 text-[11px] text-muted-foreground">
            {pendingCount} pago{pendingCount === 1 ? "" : "s"} esperando
            decisión de F&U.
          </p>
        )}
      </section>

      {/* Cuentas bancarias (CRUD) */}
      {canReadSettings && <PaymentMethodsSection permissions={permissions} />}

      {/* Diálogo de rechazo — motivo obligatorio */}
      <Dialog
        open={rejectTarget !== null}
        onOpenChange={(v) => !v && setRejectTarget(null)}
      >
        <DialogContent className="rounded-[1.5rem] border-black/10 p-6 sm:max-w-md">
          <DialogTitle className="font-serif text-xl font-semibold text-ink">
            Rechazar pago{" "}
            <span className="font-mono text-[13px] text-gold-deep">
              {rejectTarget?.reference}
            </span>
          </DialogTitle>
          <DialogDescription className="text-[12.5px] leading-relaxed text-muted-foreground">
            El cliente recibirá un email con el motivo y podrá volver a subir
            su comprobante con una referencia nueva.
          </DialogDescription>
          <label className="mt-2 block">
            <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
              Motivo (obligatorio, se envía al cliente)
            </span>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="El comprobante no coincide con el monto del pedido…"
              aria-label="Motivo del rechazo"
              className="focusable fu-scroll w-full rounded-2xl border border-ink/15 bg-white px-4 py-3 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
            />
          </label>
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              onClick={() => setRejectTarget(null)}
              className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink hover:border-ink/40"
            >
              Cancelar
            </button>
            <button
              disabled={rejectReason.trim().length < 5 || busyId !== null}
              onClick={() =>
                rejectTarget &&
                decide(rejectTarget, "reject", rejectReason.trim())
              }
              className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-destructive px-5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busyId === rejectTarget?.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              Rechazar y notificar
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Vista previa del comprobante */}
      <Dialog open={preview !== null} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="rounded-[1.5rem] border-black/10 p-5 sm:max-w-lg">
          <DialogTitle className="font-serif text-xl font-semibold text-ink">
            Comprobante ·{" "}
            <span className="font-mono text-[13px] text-gold-deep">
              {preview?.payment.reference}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Vista previa del comprobante subido por el cliente
          </DialogDescription>
          {preview &&
            (preview.dataUrl.startsWith("data:application/pdf") ? (
              <iframe
                src={preview.dataUrl}
                title="Comprobante PDF"
                className="h-[420px] w-full rounded-xl border border-ink/10"
              />
            ) : (
               
              <img
                src={preview.dataUrl}
                alt={`Comprobante de transferencia de ${preview.payment.customer ?? "el cliente"}`}
                className="max-h-[420px] w-full rounded-xl border border-ink/10 object-contain"
              />
            ))}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}

/* ---------- Tarjeta de un pago ---------- */

function PaymentCard({
  payment,
  canUpdate,
  busy,
  previewLoading,
  onValidate,
  onReject,
  onOpenComprobante,
}: {
  payment: AdminPayment;
  canUpdate: boolean;
  busy: boolean;
  previewLoading: boolean;
  onValidate: () => void;
  onReject: () => void;
  onOpenComprobante: () => void;
}) {
  return (
    <div className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-4 transition-colors hover:border-gold/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="font-mono text-[12px] font-semibold tracking-[0.16em] text-gold-deep">
            {payment.reference}
          </p>
          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
              PAYMENT_STATUS_STYLE[payment.status] ?? PAYMENT_STATUS_STYLE.pendiente
            )}
          >
            {PAYMENT_STATUS_LABEL[payment.status] ?? payment.status}
          </span>
          {payment.orderReference && (
            <span className="rounded-full border border-ink/12 bg-white px-2.5 py-0.5 text-[10px] font-medium text-ink/70">
              Pedido {payment.orderReference}
            </span>
          )}
          {payment.orderStatus && (
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[10px] font-medium",
                STATUS_STYLE[payment.orderStatus] ?? STATUS_STYLE.POR_ENCARGO
              )}
            >
              {STATUS_LABEL[payment.orderStatus] ?? payment.orderStatus}
            </span>
          )}
        </div>
        {canUpdate && payment.status === "pendiente" && (
          <div className="flex items-center gap-2">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />}
            <button
              onClick={onValidate}
              disabled={busy}
              className="focusable inline-flex h-9 items-center gap-1.5 rounded-full bg-gold-gradient px-3.5 text-[11.5px] font-semibold text-ink shadow-[0_10px_20px_-10px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.03] disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Validar pago
            </button>
            <button
              onClick={onReject}
              disabled={busy}
              className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-destructive/40 bg-white px-3.5 text-[11.5px] font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" /> Rechazar
            </button>
          </div>
        )}
      </div>

      {/* Cliente + monto */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
        <span className="font-medium text-ink/85">{payment.customer}</span>
        {payment.email && (
          <span className="truncate">{payment.email}</span>
        )}
        {payment.phone && <span>{payment.phone}</span>}
        <span className="font-semibold text-ink">
          Anticipo {formatMXN(payment.amount)}{" "}
          <span className="font-normal text-muted-foreground">
            de {formatMXN(payment.orderTotal ?? payment.amount)}
          </span>
        </span>
        {payment.attempt > 1 && <span>intento {payment.attempt}</span>}
        <span>
          {new Date(payment.createdAt).toLocaleString("es-MX", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>

      {/* Comprobante */}
      <div className="mt-2.5 border-t border-ink/8 pt-2.5">
        {payment.hasComprobante ? (
          <button
            onClick={onOpenComprobante}
            className="focusable inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[11.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
          >
            {previewLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-deep" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-gold-deep" />
            )}
            Ver comprobante
            {payment.comprobanteName && (
              <span className="max-w-[180px] truncate text-muted-foreground">
                · {payment.comprobanteName}
              </span>
            )}
          </button>
        ) : (
          <p className="text-[11px] italic text-muted-foreground">
            Sin comprobante aún — el cliente puede subirlo hasta{" "}
            {new Date(payment.expiresAt).toLocaleString("es-MX", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        )}
      </div>

      {/* Resultado de la decisión */}
      {payment.validatedBy && (
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          {payment.status === "validado" ? "Validado" : "Rechazado"} por{" "}
          <span className="font-medium text-ink/80">{payment.validatedBy}</span>
          {payment.validatedAt &&
            ` · ${new Date(payment.validatedAt).toLocaleString("es-MX", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}`}
        </p>
      )}
      {payment.status === "rechazado" && payment.rejectionReason && (
        <p className="mt-1 rounded-lg bg-destructive/8 px-2.5 py-1.5 text-[11px] leading-relaxed text-destructive">
          <strong>Motivo:</strong> {payment.rejectionReason}
        </p>
      )}
    </div>
  );
}

/* ============================================================
 * Cuentas bancarias — CRUD completo (recurso settings)
 * ============================================================ */

const EMPTY_METHOD: Omit<AdminPaymentMethod, "id" | "createdAt" | "updatedAt"> = {
  bankName: "",
  accountHolder: "",
  accountNumber: "",
  clabe: "",
  swift: "",
  instructions: "",
  isActive: true,
  displayOrder: 0,
};

function PaymentMethodsSection({
  permissions,
}: {
  permissions: PermissionMap;
}) {
  const can = (resource: string, action: string) =>
    permissions[resource]?.includes(action) ?? false;
  const canCreate = can("settings", "create");
  const canUpdate = can("settings", "update");
  const canDelete = can("settings", "delete");

  const [methods, setMethods] = useState<AdminPaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<
    (typeof EMPTY_METHOD) & { id?: string }
  >({ ...EMPTY_METHOD });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/payment-methods");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al cargar cuentas");
      }
      setMethods(json.methods as AdminPaymentMethod[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al cargar cuentas");
      setMethods([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(load);
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        bankName: editing.bankName.trim(),
        accountHolder: editing.accountHolder.trim(),
        accountNumber: editing.accountNumber.trim(),
        clabe: editing.clabe.trim(),
        swift: editing.swift.trim(),
        instructions: editing.instructions.trim(),
        isActive: editing.isActive,
        displayOrder: Number(editing.displayOrder) || 0,
      };
      if (!payload.bankName || !payload.accountHolder) {
        throw new Error("Banco y titular son obligatorios");
      }
      const res = await apiFetch("/api/admin/payment-methods", {
        method: editing.id ? "PATCH" : "POST",
        body: editing.id ? { id: editing.id, ...payload } : payload,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo guardar");
      }
      toast.success(
        editing.id ? "Cuenta actualizada" : "Cuenta bancaria creada"
      );
      setDialogOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (method: AdminPaymentMethod) => {
    setDeletingId(method.id);
    try {
      const res = await apiFetch("/api/admin/payment-methods", {
        method: "DELETE",
        body: { id: method.id },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo eliminar");
      }
      toast.success(`Cuenta de ${method.bankName} eliminada`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="kicker text-[9px] text-muted-foreground">
            Datos bancarios · sin tocar código
          </p>
          <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
            Cuentas para transferencias
          </h3>
        </div>
        {canCreate && (
          <button
            onClick={() => {
              setEditing({ ...EMPTY_METHOD });
              setDialogOpen(true);
            }}
            className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[12.5px] font-semibold text-pearl transition-opacity hover:opacity-85"
          >
            <Plus className="h-4 w-4" /> Añadir cuenta
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
        </div>
      ) : methods.length === 0 ? (
        <p className="py-8 text-center text-[12.5px] text-muted-foreground">
          Sin cuentas configuradas: añade la primera para que el checkout
          muestre los datos de transferencia.
        </p>
      ) : (
        <div className="fu-scroll mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
          {methods.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/8 bg-pearl-deep/40 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <Landmark className="h-4 w-4 text-gold-deep" />
                  {m.bankName}
                  {!m.isActive && (
                    <span className="rounded-full border border-ink/15 bg-white px-2 py-0.5 text-[9px] font-medium text-muted-foreground">
                      Inactiva
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {m.accountHolder}
                  {m.accountNumber && ` · Cuenta ${m.accountNumber}`}
                  {m.clabe && ` · CLABE ${m.clabe}`}
                  {m.swift && ` · SWIFT ${m.swift}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canUpdate && (
                  <button
                    onClick={() => {
                      setEditing({ ...m });
                      setDialogOpen(true);
                    }}
                    className="focusable inline-flex h-9 items-center rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-medium text-ink hover:border-gold hover:text-gold-deep"
                  >
                    Editar
                  </button>
                )}
                {canUpdate && (
                  <button
                    onClick={async () => {
                      await apiFetch("/api/admin/payment-methods", {
                        method: "PATCH",
                        body: { id: m.id, isActive: !m.isActive },
                      });
                      await load();
                    }}
                    className="focusable inline-flex h-9 items-center rounded-full border border-ink/15 bg-white px-3.5 text-[11.5px] font-medium text-ink hover:border-gold hover:text-gold-deep"
                  >
                    {m.isActive ? "Desactivar" : "Activar"}
                  </button>
                )}
                {canDelete && (
                  <button
                    onClick={() => remove(m)}
                    disabled={deletingId === m.id}
                    className="focusable inline-flex h-9 items-center rounded-full border border-destructive/40 bg-white px-3 text-[11.5px] font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
                    aria-label={`Eliminar cuenta de ${m.bankName}`}
                  >
                    {deletingId === m.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Eliminar"
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Diálogo alta/edición de cuenta */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="fu-scroll max-h-[88vh] rounded-[1.5rem] border-black/10 p-6 sm:max-w-md">
          <DialogTitle className="font-serif text-xl font-semibold text-ink">
            {editing.id ? "Editar cuenta" : "Nueva cuenta bancaria"}
          </DialogTitle>
          <DialogDescription className="text-[12.5px] text-muted-foreground">
            Estos datos se muestran al cliente en el checkout y en el email de
            instrucciones.
          </DialogDescription>
          <div className="mt-2 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  Banco *
                </span>
                <Input
                  value={editing.bankName}
                  onChange={(e) => setEditing({ ...editing, bankName: e.target.value })}
                  placeholder="BBVA"
                  className={cn(inputCls, "pl-4")}
                  aria-label="Banco"
                />
              </label>
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  Titular *
                </span>
                <Input
                  value={editing.accountHolder}
                  onChange={(e) =>
                    setEditing({ ...editing, accountHolder: e.target.value })
                  }
                  placeholder="F&U Perfumes SA de CV"
                  className={cn(inputCls, "pl-4")}
                  aria-label="Titular de la cuenta"
                />
              </label>
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  Número de cuenta
                </span>
                <Input
                  value={editing.accountNumber}
                  onChange={(e) =>
                    setEditing({ ...editing, accountNumber: e.target.value })
                  }
                  placeholder="0123456789"
                  className={cn(inputCls, "pl-4 font-mono")}
                  aria-label="Número de cuenta"
                />
              </label>
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  CLABE
                </span>
                <Input
                  value={editing.clabe}
                  onChange={(e) => setEditing({ ...editing, clabe: e.target.value })}
                  placeholder="012180012345678901"
                  className={cn(inputCls, "pl-4 font-mono")}
                  aria-label="CLABE interbancaria"
                />
              </label>
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  SWIFT / BIC
                </span>
                <Input
                  value={editing.swift}
                  onChange={(e) => setEditing({ ...editing, swift: e.target.value })}
                  placeholder="BCMXMXMM"
                  className={cn(inputCls, "pl-4 font-mono")}
                  aria-label="SWIFT o BIC"
                />
              </label>
              <label className="block">
                <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                  Orden de mostrado
                </span>
                <Input
                  type="number"
                  min={0}
                  value={editing.displayOrder}
                  onChange={(e) =>
                    setEditing({ ...editing, displayOrder: Number(e.target.value) })
                  }
                  className={cn(inputCls, "pl-4")}
                  aria-label="Orden de mostrado"
                />
              </label>
            </div>
            <label className="block">
              <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
                Instrucciones para el cliente
              </span>
              <textarea
                value={editing.instructions}
                onChange={(e) =>
                  setEditing({ ...editing, instructions: e.target.value })
                }
                rows={3}
                placeholder="Transfiere por SPEI con el concepto exacto y sube tu comprobante…"
                aria-label="Instrucciones"
                className="focusable fu-scroll w-full rounded-2xl border border-ink/15 bg-white px-4 py-3 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
              />
            </label>
            <label className="flex items-center gap-2.5 text-[12.5px] font-medium text-ink">
              <input
                type="checkbox"
                checked={editing.isActive}
                onChange={(e) =>
                  setEditing({ ...editing, isActive: e.target.checked })
                }
                className="h-4 w-4 accent-gold"
                aria-label="Cuenta activa"
              />
              Cuenta activa (visible en el checkout)
            </label>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              onClick={() => setDialogOpen(false)}
              className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink hover:border-ink/40"
            >
              Cancelar
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="focusable bg-gold-gradient inline-flex h-11 items-center gap-2 rounded-full px-5 text-[12.5px] font-semibold text-ink disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing.id ? "Guardar cambios" : "Crear cuenta"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
