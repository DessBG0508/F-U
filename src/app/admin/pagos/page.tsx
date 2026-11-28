import { getSessionUser } from "@/lib/auth";
import { resolveAccess, hasPermission } from "@/lib/rbac";
import { ShieldOff, Landmark } from "lucide-react";
import { AdminPanel } from "@/components/fu/admin-panel";
import type { PermissionMap } from "@/components/fu/admin-panel";

export const dynamic = "force-dynamic";

/**
 * /admin/pagos — panel de validación de pagos por transferencia.
 * Acceso directo para el equipo de F&U Perfumes: lista de pagos pendientes,
 * comprobante, validar/rechazar con motivo y CRUD de cuentas bancarias.
 * Sin permiso orders:read se muestra una tarjeta de acceso denegado.
 */
export default async function AdminPagosPage() {
  const user = await getSessionUser();
  let allowed = false;
  let roles: string[] = [];
  let permissions: PermissionMap = {};

  if (user) {
    try {
      const access = await resolveAccess(user);
      roles = access.roles;
      permissions = access.permissions;
      allowed = hasPermission(permissions, "orders", "read");
    } catch {
      allowed = false;
    }
  }

  return (
    <div className="fu-grain min-h-screen pb-20 pt-[104px]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <p className="kicker text-[9px] text-gold-deep">
          Sistema de pagos híbrido · transferencias
        </p>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight text-ink md:text-5xl">
          Validación de <em className="text-gold-gradient not-italic">pagos</em>
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          Revisa los comprobantes que suben los clientes, valida o rechaza cada
          transferencia con motivo y mantén las cuentas bancarias al día. Cada
          decisión notifica al cliente y queda en la bitácora.
        </p>

        {!user ? (
          <div className="mt-10 rounded-[2rem] border border-ink/8 bg-white/85 p-10 text-center shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)]">
            <Landmark className="mx-auto h-8 w-8 text-gold-deep" />
            <p className="mt-4 font-serif text-xl italic text-ink">
              Inicia sesión para continuar
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              Esta área está reservada al equipo de F&U Perfumes.
            </p>
            <a
              href="/cuenta"
              className="focusable mt-6 inline-flex h-11 items-center rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl"
            >
              Ir a mi cuenta
            </a>
          </div>
        ) : !allowed ? (
          <div className="mt-10 rounded-[2rem] border border-destructive/25 bg-destructive/5 p-10 text-center">
            <ShieldOff className="mx-auto h-8 w-8 text-destructive" />
            <p className="mt-4 font-serif text-xl italic text-ink">
              Acceso denegado
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              No tienes permiso para consultar pagos. Este intento ha quedado
              registrado.
            </p>
            <a
              href="/cuenta"
              className="focusable mt-6 inline-flex h-11 items-center rounded-full border border-ink/15 bg-white px-6 text-[13px] font-medium text-ink hover:border-gold"
            >
              Volver a mi cuenta
            </a>
          </div>
        ) : (
          <AdminPanel
            adminName={user.name}
            adminEmail={user.email}
            adminTotpEnabled={user.totpEnabled ?? true}
            roles={roles}
            permissions={permissions}
            initialTab="pagos"
          />
        )}
      </div>
    </div>
  );
}
