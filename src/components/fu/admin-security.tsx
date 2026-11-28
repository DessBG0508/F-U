"use client";

import { KeyRound, ShieldCheck, TriangleAlert } from "lucide-react";
import { PasswordChangeForm } from "./password-change";
import { PrivacyPanel } from "./privacy-panel";

/**
 * Pestaña "Seguridad" del panel admin:
 *  · Estado del 2FA (obligatorio para la cuenta de administración).
 *  · Cambio de contraseña con política fuerte.
 *  · Resumen de las protecciones activas (referencia a SECURITY.md).
 */

export function AdminSecurityTab({
  adminEmail,
  totpEnabled,
}: {
  adminEmail: string;
  totpEnabled: boolean;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* 2FA + estado */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <p className="kicker text-[9px] text-muted-foreground">
              Cuenta de administración
            </p>
            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
              Verificación en dos pasos
            </h3>
          </div>
          <KeyRound className="h-5 w-5 text-gold-deep" />
        </div>

        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-[12.5px] text-ink/80">
            <span className="font-mono text-[11px] text-muted-foreground">
              {adminEmail}
            </span>
          </p>
          {totpEnabled ? (
            <p className="flex items-center gap-2 rounded-xl border border-success-line bg-success-soft px-3.5 py-3 text-[12.5px] font-medium text-success">
              <ShieldCheck className="h-4 w-4" />
              2FA activa — cada inicio de sesión pide un código de tu app
              autenticadora.
            </p>
          ) : (
            <p className="flex items-center gap-2 rounded-xl border border-gold-line bg-gold-tint px-3.5 py-3 text-[12.5px] font-medium text-gold-deep">
              <TriangleAlert className="h-4 w-4" />
              2FA pendiente — cierra sesión y vuelve a entrar para configurarla
              (es obligatoria para administradores).
            </p>
          )}
          <p className="text-[10.5px] leading-relaxed text-muted-foreground">
            El secreto 2FA se guarda cifrado (AES-256-GCM). Para reconfigurar
            con otra app: restablece el secreto desde el servidor y vuelve a
            iniciar sesión (ver SECURITY.md §2FA).
          </p>
        </div>
      </section>

      {/* Cambio de contraseña */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <p className="kicker text-[9px] text-muted-foreground">
              Rotación de credenciales
            </p>
            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
              Cambiar contraseña
            </h3>
          </div>
          <ShieldCheck className="h-5 w-5 text-gold-deep" />
        </div>
        <div className="mt-4">
          <PasswordChangeForm />
        </div>
      </section>

      {/* Protecciones activas */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur lg:col-span-2">
        <p className="kicker text-[9px] text-muted-foreground">
          Protecciones del sitio
        </p>
        <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink">
          Estado de seguridad
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Rate limiting", "5/min por IP en auth · 60/min en panel admin"],
            ["CSRF", "Doble envío de cookie en todas las rutas mutantes"],
            ["CSP + HSTS", "Nonce por petición, X-Frame-Options, nosniff"],
            ["Política de contraseñas", "12+ caracteres, comprobación HIBP"],
            ["Anti-bot", "Honeypot en formularios · Turnstile al activar claves"],
            ["Auditoría", "Acciones admin y eventos de sesión registrados"],
          ].map(([title, hint]) => (
            <div
              key={title}
              className="rounded-xl border border-ink/8 bg-pearl-deep/40 px-3.5 py-3"
            >
              <p className="text-[12.5px] font-semibold text-ink">{title}</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                {hint}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[10.5px] text-muted-foreground">
          Runbook completo de rotación de secrets e incident response:
          <span className="font-mono"> SECURITY.md</span>
        </p>
      </section>

      {/* Derechos ARCO también para el personal (sus propios datos) */}
      <section className="rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur lg:col-span-2">
        <PrivacyPanel
          name={adminEmail}
          email={adminEmail}
          phone={null}
          canCancel={false}
        />
      </section>
    </div>
  );
}
