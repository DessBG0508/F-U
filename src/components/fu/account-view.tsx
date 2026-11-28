"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  ShoppingBag,
  User,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch, botFields } from "@/lib/api-client";
import { switchAccountScope } from "@/lib/store";
import { STATUS_LABEL, STATUS_STYLE } from "@/lib/order-status";
import { formatMXN } from "@/lib/types";
import { TurnstileWidget } from "./turnstile";
import { FuWordmark } from "./fu-logo";
import { PasswordChangeForm } from "./password-change";
import { PrivacyPanel } from "./privacy-panel";
import { ComprobanteUpload } from "./comprobante-upload";
import { retryImport } from "@/lib/dynamic-retry";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/* El panel de administración SOLO se carga si el usuario es staff — los
 * clientes nunca descargan ese bundle (que es el más pesado de la app).
 * Va envuelto en retryImport(): si la pestaña quedó con una sesión vieja
 * (servidor reiniciado) y el chunk ya no coincide, reintenta y al final
 * autorrepara recargando una vez en lugar de morir en silencio. */
const AdminPanel = dynamic(
  () => retryImport(() => import("./admin-panel").then((m) => m.AdminPanel)),
  {
    ssr: false,
    loading: () => (
      <div className="mt-16 flex justify-center" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-gold-deep" aria-hidden />
      </div>
    ),
  }
);

type MeUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  totpEnabled?: boolean;
  roles?: string[]; // RBAC granular (superadmin, admin, editor, finance, support)
  permissions?: Record<string, string[]>;
};

const STAFF_ROLES = ["superadmin", "admin", "editor", "finance", "support"];

function isStaffUser(me: MeUser): boolean {
  return (
    (me.roles?.some((r) => STAFF_ROLES.includes(r)) ?? false) ||
    me.role === "ADMIN" // retrocompatibilidad con instalaciones previas
  );
}

type OrderItem = { name: string; sizeLabel: string; price: number; qty: number };
type PaymentInfo = {
  reference: string;
  amount: number;
  currency: string;
  attempt: number;
  status: "pendiente" | "validado" | "rechazado";
  hasComprobante: boolean;
  comprobanteName: string | null;
  comprobanteType: string | null;
  expiresAt: string;
  rejectionReason: string | null;
  validatedAt: string | null;
};
type OrderRow = {
  reference: string;
  customer: string;
  items: OrderItem[];
  total: number;
  status: string;
  paymentMethod?: string;
  createdAt: string;
  payment?: PaymentInfo;
};

const STATUS_STEP: Record<string, number> = {
  POR_ENCARGO: 0,
  pendiente_pago: 0,
  comprobante_subido: 1,
  pago_rechazado: 1,
  pago_confirmado: 2,
  en_produccion: 2,
  EN_TALLER: 3,
  LISTO: 4,
  ENTREGADO: 5,
};
const TIMELINE = ["Reserva", "Pago", "Preparación", "Punto de entrega", "Listo", "Entregado"];

/** Estados en los que el cliente aún debe subir (o resubir) comprobante. */
const NEEDS_COMPROBANTE = new Set(["pendiente_pago", "pago_rechazado"]);

export function AccountView() {
  const [me, setMe] = useState<MeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"login" | "register">("login");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  /* AUDITORÍA A7 — error visible con reintento (antes: catch silencioso
   * que mostraba "vacío" o el formulario de login ante fallos de red). */
  const [meError, setMeError] = useState(false);
  const [ordersError, setOrdersError] = useState(false);

  const loadMe = useCallback(async (): Promise<MeUser | null | "error"> => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) throw new Error(`me ${res.status}`);
      const data = await res.json();
      setMe(data.user ?? null);
      setMeError(false);
      return (data.user as MeUser | null) ?? null;
    } catch {
      // Fallo de red/servidor ≠ sesión cerrada: lo marcamos, no escondemos.
      setMe(null);
      setMeError(true);
      return "error";
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const res = await fetch("/api/orders/mine", { cache: "no-store" });
      if (!res.ok) throw new Error(`orders ${res.status}`);
      const data = await res.json();
      setOrders(data.orders ?? []);
      setOrdersError(false);
    } catch {
      setOrdersError(true);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    // Diferido a microtask (react-hooks/set-state-in-effect): evita la
    // cascada de renders del setState síncrono dentro del efecto.
    void Promise.resolve().then(async () => {
      const u = await loadMe();
      if (u && u !== "error") await loadOrders();
    });
  }, [loadMe, loadOrders]);

  /* El widget de subida avisa; recargamos pedidos para ver el nuevo estado */
  useEffect(() => {
    const onUpdated = () => loadOrders();
    window.addEventListener("fu:orders-updated", onUpdated);
    return () => window.removeEventListener("fu:orders-updated", onUpdated);
  }, [loadOrders]);

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    /* El carrito/wishlist de ESTA cuenta se queda en SU bucket; la
     * vista vuelve al scope anónimo (lo que el visitante tenía antes). */
    switchAccountScope(null);
    window.dispatchEvent(new Event("fu:auth-changed"));
    setMe(null);
    setOrders([]);
    toast("Sesión cerrada. Hasta pronto.");
  };

  return (
    <div className="fu-grain min-h-screen pb-20 pt-[104px]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <p className="kicker text-[9px] text-gold-deep">Tu espacio F&U</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight text-ink md:text-5xl">
          {loading ? (
            <span className="text-muted-foreground">Cargando…</span>
          ) : me ? (
            <>
              Hola,{" "}
              <em className="text-gold-gradient not-italic">
                {me.name.split(" ")[0]}
              </em>
            </>
          ) : (
            <>
              Tu <em className="text-gold-gradient not-italic">cuenta</em>
            </>
          )}
        </h1>
        <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground">
          {me
            ? isStaffUser(me)
              ? "Desde aquí gestionas la tienda según tus permisos: encargos, catálogo, clientes y más."
              : "Gestiona tu perfil y consulta el estado de tus encargos en F&U Perfumes."
            : "Inicia sesión para seguir tus encargos, o crea tu cuenta en menos de un minuto."}
        </p>

        <AnimatePresence mode="wait">
          {loading ? (
            <div key="loading" className="mt-16 flex justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-gold-deep" />
            </div>
          ) : meError && !me ? (
            <div key="neterror" className="mt-14 flex flex-col items-center text-center">
              <p className="font-serif text-xl italic text-ink">
                No pudimos verificar tu sesión
              </p>
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                Hubo un fallo de red. Inténtalo de nuevo en unos segundos.
              </p>
              <button
                onClick={() => {
                  setLoading(true);
                  void Promise.resolve().then(async () => {
                    const u = await loadMe();
                    if (u && u !== "error") await loadOrders();
                  });
                }}
                className="focusable mt-4 h-10 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold"
              >
                Reintentar
              </button>
            </div>
          ) : me ? (
            isStaffUser(me) ? (
              <AdminPanel
                adminName={me.name}
                adminEmail={me.email}
                adminTotpEnabled={me.totpEnabled ?? true}
                roles={me.roles ?? (me.role === "ADMIN" ? ["superadmin"] : [])}
                permissions={me.permissions ?? {}}
                onLogout={logout}
              />
            ) : (
            <motion.div
              key="profile"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="mt-10 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]"
            >
              {/* Perfil */}
              <div className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
                <div className="flex items-center gap-4">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gold-gradient font-serif text-2xl font-semibold text-ink">
                    {me.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="font-serif text-xl font-semibold text-ink">
                      {me.name}
                    </p>
                    <p className="text-[12.5px] text-muted-foreground">
                      Cliente F&U · Círculo dorado
                    </p>
                  </div>
                </div>

                <div className="mt-6 space-y-3 text-[13px] text-ink/80">
                  <p className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-gold-deep" />
                    {me.email}
                  </p>
                  <p className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-gold-deep" />
                    {me.phone || "Sin teléfono registrado"}
                  </p>
                  <p className="flex items-center gap-2.5">
                    <ShoppingBag className="h-4 w-4 text-gold-deep" />
                    {orders.length}{" "}
                    {orders.length === 1 ? "encargo" : "encargos"} registrados
                  </p>
                </div>

                <div className="mt-6 border-t border-ink/8 pt-5">
                  <p className="kicker mb-3 text-[9px] text-muted-foreground">
                    Seguridad
                  </p>
                  <PasswordChangeForm />
                </div>

                <PrivacyPanel
                  name={me.name}
                  email={me.email}
                  phone={me.phone}
                  canCancel={!isStaffUser(me)}
                />

                <button
                  onClick={logout}
                  className="focusable mt-6 h-11 w-full rounded-full border border-ink/15 bg-white text-[13px] font-medium text-ink transition-colors hover:border-destructive hover:text-destructive"
                >
                  Cerrar sesión
                </button>
              </div>

              {/* Pedidos */}
              <div className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
                <p className="kicker text-[9px] text-muted-foreground">
                  Mis encargos
                </p>
                {ordersLoading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
                  </div>
                ) : ordersError ? (
                  <div className="flex flex-col items-center py-10 text-center">
                    <p className="mt-3 font-serif text-xl italic text-ink">
                      No pudimos cargar tus encargos
                    </p>
                    <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                      Revisa tu conexión e inténtalo de nuevo.
                    </p>
                    <button
                      onClick={loadOrders}
                      className="focusable mt-4 h-10 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="flex flex-col items-center py-10 text-center">
                    <Clock className="h-8 w-8 text-gold-deep/60" />
                    <p className="mt-3 font-serif text-xl italic text-ink">
                      Aún no tienes encargos
                    </p>
                    <p className="mt-1.5 max-w-[260px] text-[12.5px] text-muted-foreground">
                      Cuando reserves una fragancia por encargo, aparecerá aquí
                      con su estado de preparación.
                    </p>
                    <a
                      href="/novedades"
                      className="focusable mt-4 inline-flex h-10 items-center rounded-full bg-ink px-5 text-[12.5px] font-medium text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
                    >
                      Explorar la colección
                    </a>
                  </div>
                ) : (
                  <div className="fu-scroll mt-4 max-h-[460px] space-y-4 overflow-y-auto pr-1">
                    {orders.map((o) => (
                      <OrderCard key={o.reference} order={o} />
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
            )
          ) : (
            <motion.div
              key="auth"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="mt-10 grid overflow-hidden rounded-[2rem] border border-ink/8 shadow-[0_30px_70px_-35px_rgba(42,31,38,0.4)] lg:grid-cols-[0.85fr_1.15fr]"
            >
              {/* Panel visual */}
              <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-gold-soft/70 via-white to-pearl p-8 lg:flex">
                <div
                  aria-hidden
                  className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-gold-bright/25 blur-[90px]"
                />
                <div>
                  {/* Monograma oficial de las letras F&U (máscara CSS, dorado) */}
                  <FuWordmark
                    title="F&U Perfumes"
                    className="h-11 w-12 bg-gold-gradient"
                  />
                  <p className="kicker mt-1 text-[8.5px] text-muted-foreground">
                    Perfumes
                  </p>
                </div>
                <div className="relative">
                  <p className="font-serif text-2xl italic leading-snug text-ink/85">
                    “Un círculo dorado para quienes coleccionan aromas.”
                  </p>
                  <ul className="mt-6 space-y-2.5 text-[12.5px] text-ink/70">
                    <li className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                      Seguimiento de tus encargos
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                      Acceso anticipado a novedades
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                      Historial y datos listos al reservar
                    </li>
                    <li className="flex items-center gap-2.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-gold-deep" />
                      Sesiones protegidas con 2FA y auditoría
                    </li>
                  </ul>
                </div>
              </div>

              {/* Formularios */}
              <div className="bg-white/90 p-6 backdrop-blur sm:p-8">
                {/* Tabs */}
                <div
                  role="tablist"
                  aria-label="Autenticación"
                  className="flex gap-1 rounded-full border border-ink/10 bg-pearl p-1"
                >
                  {(
                    [
                      ["login", "Iniciar sesión"],
                      ["register", "Crear cuenta"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      role="tab"
                      id={`auth-tab-${k}`}
                      aria-controls="auth-tabpanel"
                      aria-selected={tab === k}
                      onClick={() => setTab(k)}
                      className={cn(
                        "focusable flex-1 rounded-full px-4 py-2.5 text-[12.5px] font-medium transition-all duration-300",
                        tab === k
                          ? "bg-ink text-pearl shadow"
                          : "text-ink/70 hover:text-ink"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <AnimatePresence mode="wait">
                  {tab === "login" ? (
                    <motion.div
                      key="login"
                      id="auth-tabpanel"
                      role="tabpanel"
                      aria-labelledby="auth-tab-login"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.3 }}
                      className="mt-6"
                    >
                      <LoginForm
                        onDone={() => {
                          // Recarga /me completo (con roles + permisos RBAC):
                          // la respuesta del login no los incluye.
                          loadMe().then((u) => {
                            if (u && u !== "error" && isStaffUser(u)) return;
                            loadOrders();
                          });
                        }}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="register"
                      id="auth-tabpanel"
                      role="tabpanel"
                      aria-labelledby="auth-tab-register"
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.3 }}
                      className="mt-6"
                    >
                      <RegisterForm
                        onDone={() => {
                          loadMe().then(() => loadOrders());
                        }}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---------- Formularios ---------- */

function Field({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ElementType;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
        {label}
      </span>
      <span className="relative block">
        <Icon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        {children}
      </span>
    </label>
  );
}

const inputCls =
  "focusable h-12 w-full rounded-full border border-ink/15 bg-white pl-10 pr-4 text-[14px] text-ink placeholder:text-muted-foreground/70 focus:border-gold";

/**
 * Input de contraseña con botón de ojo (mostrar/ocultar).
 * `type="button"` para no enviar el formulario; aria-pressed comunica
 * el estado a lectores de pantalla.
 */
function PasswordField({
  icon,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field icon={icon} label={label}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={show ? "text" : "password"}
        required={required}
        placeholder={placeholder}
        aria-label={label}
        autoComplete={autoComplete}
        className={cn(inputCls, "pr-12")}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={show}
        className="focusable absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-pearl hover:text-gold-deep"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </Field>
  );
}

/** Campo trampa anti-bot: invisible para humanos, irresistible para bots. */
function Honeypot({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
      <label>
        Sitio web (no llenar)
        <input
          tabIndex={-1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

type MfaState =
  | { kind: "none" }
  | { kind: "setup"; otpauth: string }
  | { kind: "code" };

function LoginForm({ onDone }: { onDone: (u: MeUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfa, setMfa] = useState<MfaState>({ kind: "none" });
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const startedAt = useRef(Date.now());
  /* AUDITORÍA B12 — flujo "¿olvidaste tu contraseña?" con anti-bot completo. */
  const [forgot, setForgot] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: {
          email: email.trim(),
          password,
          ...botFields(hp, startedAt.current),
          turnstileToken,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");

      if (data.mfa === "setup_required") {
        // Enrolamiento 2FA obligatorio (cuenta admin).
        const QRCode = await import("qrcode");
        setQr(await QRCode.toDataURL(data.otpauth, { margin: 1, width: 180 }));
        setMfa({ kind: "setup", otpauth: data.otpauth });
        return;
      }
      if (data.mfa === "code_required") {
        setMfa({ kind: "code" });
        return;
      }

      toast.success(`Bienvenido de nuevo, ${data.user.name.split(" ")[0]}`);
      /* Scope por cuenta: el carrito/wishlist cargan desde SU bucket —
       * lo del visitante anónimo queda guardado y NO se mezcla. */
      switchAccountScope(data.user.id);
      window.dispatchEvent(new Event("fu:auth-changed"));
      onDone(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al iniciar sesión");
      startedAt.current = Date.now();
    } finally {
      setSending(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setVerifying(true);
    try {
      const res = await apiFetch("/api/auth/2fa/verify", {
        method: "POST",
        body: { code },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      toast.success(`Bienvenido de nuevo, ${data.user.name.split(" ")[0]}`);
      switchAccountScope(data.user.id);
      window.dispatchEvent(new Event("fu:auth-changed"));
      onDone(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al verificar");
    } finally {
      setVerifying(false);
    }
  };

  if (forgot) {
    return <ForgotPasswordForm onBack={() => setForgot(false)} />;
  }

  if (mfa.kind !== "none") {
    return (
      <form onSubmit={verify} className="space-y-4">
        {mfa.kind === "setup" ? (
          <div className="rounded-2xl border border-gold/30 bg-gold-soft/20 p-4 text-center">
            <p className="kicker text-[9px] text-gold-deep">
              Seguridad · segundo paso obligatorio
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink/80">
              La cuenta de administración requiere verificación en dos pasos.
              Escanea este código con tu app autenticadora (Google
              Authenticator, Authy, 1Password…).
            </p>
            {qr && (
              <img
                src={qr}
                alt="Código QR de configuración 2FA — escanéalo con tu app autenticadora"
                className="mx-auto mt-3 rounded-xl border border-ink/10 bg-white p-2"
                width={180}
                height={180}
              />
            )}
          </div>
        ) : (
          <p className="rounded-2xl border border-ink/10 bg-pearl-deep/40 p-3 text-center text-[12.5px] text-ink/80">
            Escribe el código de 6 dígitos de tu app autenticadora.
          </p>
        )}
        <Field icon={Lock} label="Código 2FA">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            placeholder="000000"
            aria-label="Código de verificación en dos pasos"
            className={cn(inputCls, "text-center font-mono tracking-[0.4em]")}
          />
        </Field>
        {error && (
          <p className="text-[12px] font-medium text-destructive">{error}</p>
        )}
        <button
          type="submit"
          disabled={verifying || code.length !== 6}
          className="focusable bg-gold-gradient flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
        >
          {verifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Verificando…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" /> Verificar y entrar
            </>
          )}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Honeypot value={hp} onChange={setHp} />
      <Field icon={Mail} label="Correo electrónico">
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          placeholder="tucorreo@ejemplo.com"
          aria-label="Correo electrónico"
          className={inputCls}
        />
      </Field>
      <PasswordField
        icon={Lock}
        label="Contraseña"
        value={password}
        onChange={setPassword}
        placeholder="Tu contraseña"
        autoComplete="current-password"
        required
      />
      <TurnstileWidget onToken={setTurnstileToken} />
      {error && (
        <p className="text-[12px] font-medium text-destructive">{error}</p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="focusable bg-gold-gradient flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Entrando…
          </>
        ) : (
          <>
            <User className="h-4 w-4" /> Iniciar sesión
          </>
        )}
      </button>
      <p className="text-center text-[11px] text-muted-foreground">
        ¿Primera vez? Crea tu cuenta con la pestaña de arriba — toma menos de
        un minuto.
      </p>
      <button
        type="button"
        onClick={() => {
          setForgot(true);
          setError("");
          startedAt.current = Date.now();
        }}
        className="focusable mx-auto block text-[12px] font-medium text-gold-deep underline underline-offset-2 hover:text-ink"
      >
        ¿Olvidaste tu contraseña?
      </button>
    </form>
  );
}

/**
 * AUDITORÍA B12 — recuperación de contraseña: honeypot + time-trap +
 * Turnstile, misma respuesta anti-enumeración que el endpoint.
 */
function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const startedAt = useRef(Date.now());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const res = await apiFetch("/api/auth/reset-request", {
        method: "POST",
        body: {
          email: email.trim(),
          ...botFields(hp, startedAt.current),
          turnstileToken,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al enviar la solicitud");
      startedAt.current = Date.now();
    } finally {
      setSending(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <p className="rounded-2xl border border-gold/30 bg-gold-soft/20 p-4 text-center text-[12.5px] leading-relaxed text-ink/80">
          Si la cuenta existe, te enviamos un correo con el enlace para
          restablecer tu contraseña (expira en 30 minutos).
        </p>
        <button
          type="button"
          onClick={onBack}
          className="focusable h-11 w-full rounded-full bg-ink text-[13px] font-semibold text-pearl"
        >
          Volver a iniciar sesión
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Honeypot value={hp} onChange={setHp} />
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
        Escribe el correo de tu cuenta y te enviaremos un enlace para crear una
        contraseña nueva.
      </p>
      <Field icon={Mail} label="Correo electrónico">
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          placeholder="tucorreo@ejemplo.com"
          aria-label="Correo electrónico para recuperar la contraseña"
          className={inputCls}
        />
      </Field>
      <TurnstileWidget onToken={setTurnstileToken} />
      {error && <p className="text-[12px] font-medium text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={sending}
        className="focusable bg-gold-gradient flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Enviando…
          </>
        ) : (
          <>
            <Mail className="h-4 w-4" /> Enviar enlace de recuperación
          </>
        )}
      </button>
      <button
        type="button"
        onClick={onBack}
        className="focusable mx-auto block text-[12px] font-medium text-muted-foreground underline underline-offset-2 hover:text-ink"
      >
        Volver a iniciar sesión
      </button>
    </form>
  );
}

function RegisterForm({ onDone }: { onDone: (u: MeUser) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const startedAt = useRef(Date.now());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) {
      setError("Escribe tu nombre completo");
      return;
    }
    if (
      password.length < 12 ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      setError(
        "La contraseña necesita 12+ caracteres con mayúscula, número y símbolo"
      );
      return;
    }
    setSending(true);
    try {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          ...botFields(hp, startedAt.current),
          turnstileToken,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      toast.success("Cuenta creada — bienvenido al círculo F&U");
      /* Cuenta nueva → scope propio desde el primer momento */
      switchAccountScope(data.user.id);
      window.dispatchEvent(new Event("fu:auth-changed"));
      onDone(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear cuenta");
      startedAt.current = Date.now();
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Honeypot value={hp} onChange={setHp} />
      <Field icon={User} label="Nombre completo">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          placeholder="Nombre y apellido"
          aria-label="Nombre completo"
          className={inputCls}
        />
      </Field>
      <Field icon={Mail} label="Correo electrónico">
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
          placeholder="tucorreo@ejemplo.com"
          aria-label="Correo electrónico"
          className={inputCls}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field icon={Phone} label="Teléfono (opcional)">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            placeholder="800-000-0000"
            aria-label="Teléfono"
            className={inputCls}
          />
        </Field>
        <PasswordField
          icon={Lock}
          label="Contraseña"
          value={password}
          onChange={setPassword}
          placeholder="12+ caracteres"
          autoComplete="new-password"
          required
        />
      </div>
      <p className="text-[10.5px] leading-relaxed text-muted-foreground">
        Mínimo 12 caracteres con mayúscula, número y símbolo — así protegemos
        tu círculo F&U.
      </p>
      <TurnstileWidget onToken={setTurnstileToken} />
      {error && (
        <p className="text-[12px] font-medium text-destructive">{error}</p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="focusable bg-gold-gradient flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Creando cuenta…
          </>
        ) : (
          <>
            <User className="h-4 w-4" /> Crear mi cuenta
          </>
        )}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        Al crear tu cuenta aceptas los{" "}
        <a
          href="/legal/terminos"
          className="text-gold-deep underline underline-offset-4"
        >
          Términos & Condiciones
        </a>{" "}
        y el{" "}
        <a
          href="/legal/privacidad"
          className="text-gold-deep underline underline-offset-4"
        >
          Aviso de Privacidad
        </a>
        .
      </p>
    </form>
  );
}

/* ---------- Tarjeta de pedido ---------- */

function OrderCard({ order }: { order: OrderRow }) {
  const step = STATUS_STEP[order.status] ?? 0;
  const p = order.payment;
  const needsComprobante = NEEDS_COMPROBANTE.has(order.status);
  const rejected = order.status === "pago_rechazado";
  const expired =
    p && p.status === "pendiente" && new Date(p.expiresAt) < new Date();

  return (
    <div className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[12px] font-semibold tracking-[0.16em] text-gold-deep">
          {order.reference}
        </p>
        <p className="font-serif text-[15px] font-semibold text-ink">
          {formatMXN(order.total)}
        </p>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {new Date(order.createdAt).toLocaleDateString("es-MX", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}{" "}
        ·{" "}
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[9.5px] font-medium",
            STATUS_STYLE[order.status] ?? STATUS_STYLE.POR_ENCARGO
          )}
        >
          {STATUS_LABEL[order.status] ?? order.status}
        </span>
      </p>

      {/* Timeline */}
      <div className="mt-3 flex items-center gap-1.5">
        {TIMELINE.map((s, i) => (
          <div key={s} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={cn(
                "h-1.5 w-full rounded-full",
                rejected && i === 1
                  ? "bg-destructive/60"
                  : i <= step
                    ? "bg-gold-gradient"
                    : "bg-ink/10"
              )}
            />
            <span
              className={cn(
                "text-[8.5px] tracking-wide",
                i <= step ? "text-gold-deep font-medium" : "text-muted-foreground"
              )}
            >
              {s}
            </span>
          </div>
        ))}
      </div>

      {/* Pago por transferencia */}
      {p && (
        <div className="mt-3 rounded-xl border border-ink/10 bg-white/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
              <Landmark className="h-3.5 w-3.5 text-gold-deep" />
              Pago <span className="font-mono tracking-wide">{p.reference}</span>
              {p.attempt > 1 && (
                <span className="text-[9.5px] font-normal text-muted-foreground">
                  · intento {p.attempt}
                </span>
              )}
            </p>
            <PaymentStatusChip order={order} payment={p} />
          </div>

          {/* Motivo de rechazo */}
          {rejected && p.rejectionReason && (
            <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-destructive/8 px-2.5 py-2 text-[11.5px] leading-relaxed text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Motivo del rechazo:</strong> {p.rejectionReason}
              </span>
            </p>
          )}

          {/* Plazo de 72 h */}
          {!expired && p.status === "pendiente" && (
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
              <Clock className="h-3 w-3 text-gold-deep" />
              {p.hasComprobante
                ? "Comprobante recibido — en revisión del equipo F&U"
                : `Sube tu comprobante antes del ${new Date(p.expiresAt).toLocaleString("es-MX", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`}
            </p>
          )}
          {expired && (
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] font-medium text-destructive">
              <AlertTriangle className="h-3 w-3" />
              El plazo de 72 h venció — escribe a atencion@fuperfumes.com
            </p>
          )}

          {/* Acciones del cliente */}
          {needsComprobante && !expired && (
            <div className="mt-2.5">
              <ComprobanteUpload
                reference={p.reference}
                compact
                onUploaded={() => {
                  /* El estado se refresca con la recarga de pedidos */
                  window.dispatchEvent(new CustomEvent("fu:orders-updated"));
                }}
              />
            </div>
          )}

          {/* Ver comprobante ya enviado */}
          {p.hasComprobante && !needsComprobante && (
            <ViewComprobanteButton payment={p} />
          )}
        </div>
      )}

      <div className="mt-3 space-y-1 border-t border-ink/8 pt-3">
        {order.items.map((it, i) => (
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
            <span>{formatMXN(it.price * it.qty)}</span>
          </div>
        ))}
      </div>

      {/* Desglose anticipo / restante (transferencia) */}
      {p && (
        <div className="mt-2 space-y-0.5 border-t border-ink/8 pt-2 text-[11.5px]">
          <div className="flex items-center justify-between">
            <span className="font-medium text-ink">
              Anticipo (50%) — para reservar
            </span>
            <span className="font-semibold text-ink">{formatMXN(p.amount)}</span>
          </div>
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Restante — al momento de la entrega</span>
            <span>{formatMXN(Math.max(0, order.total - p.amount))}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* Chip del estado del pago (transferencia) */
function PaymentStatusChip({
  payment,
}: {
  order: OrderRow;
  payment: PaymentInfo;
}) {
  const map: Record<string, { label: string; cls: string }> = {
    pendiente: {
      label: "Pendiente de validación",
      cls: "border-gold-line bg-gold-tint text-gold-deep",
    },
    validado: {
      label: "Pago validado",
      cls: "border-success-line bg-success-soft text-success",
    },
    rechazado: {
      label: "Pago rechazado",
      cls: "border-destructive/30 bg-destructive/10 text-destructive",
    },
  };
  const chip = map[payment.status] ?? map.pendiente;
  return (
    <span
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-[9.5px] font-semibold",
        chip.cls
      )}
    >
      {chip.label}
    </span>
  );
}

/* Ver el comprobante enviado (data URL bajo demanda) */
function ViewComprobanteButton({ payment }: { payment: PaymentInfo }) {
  const [open, setOpen] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const openPreview = async () => {
    setOpen(true);
    if (dataUrl) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/payments/file?reference=${encodeURIComponent(payment.reference)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo cargar el comprobante");
      }
      setDataUrl(json.dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar");
    } finally {
      setLoading(false);
    }
  };

  const isPdf = (dataUrl ?? "").startsWith("data:application/pdf");

  return (
    <>
      <button
        type="button"
        onClick={openPreview}
        className="focusable mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[11.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
      >
        <FileText className="h-3.5 w-3.5 text-gold-deep" />
        Ver mi comprobante
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-[1.5rem] border-black/10 p-5 sm:max-w-lg">
          <DialogTitle className="font-serif text-xl font-semibold text-ink">
            Comprobante ·{" "}
            <span className="font-mono text-[13px] text-gold-deep">
              {payment.reference}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Vista previa del comprobante de transferencia
          </DialogDescription>
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-gold-deep" />
            </div>
          ) : error ? (
            <p className="py-6 text-center text-[12.5px] text-destructive">
              {error}
            </p>
          ) : isPdf ? (
            <iframe
              src={dataUrl ?? ""}
              title="Comprobante PDF"
              className="h-[420px] w-full rounded-xl border border-ink/10"
            />
          ) : (
             
            <img
              src={dataUrl ?? ""}
              alt="Comprobante de transferencia enviado por el cliente"
              className="max-h-[420px] w-full rounded-xl border border-ink/10 object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
