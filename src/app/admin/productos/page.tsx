import { getSessionUser } from "@/lib/auth";
import { resolveAccess, hasPermission } from "@/lib/rbac";
import { ShieldOff, Layers } from "lucide-react";
import { AdminPanel } from "@/components/fu/admin-panel";
import type { PermissionMap } from "@/components/fu/admin-panel";

export const dynamic = "force-dynamic";

/**
 * /admin/productos — catálogo Sephora-grade: CRUD con variantes, stock,
 * galería, pirámide olfativa y acciones masivas. Requiere products:read.
 */
export default async function AdminProductosPage() {
  const user = await getSessionUser();
  let allowed = false;
  let roles: string[] = [];
  let permissions: PermissionMap = {};

  if (user) {
    try {
      const access = await resolveAccess(user);
      roles = access.roles;
      permissions = access.permissions;
      allowed = hasPermission(permissions, "products", "read");
    } catch {
      allowed = false;
    }
  }

  return (
    <div className="fu-grain min-h-screen pb-20 pt-[104px]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <p className="kicker text-[9px] text-gold-deep">
          Catálogo normalizado · variantes · stock
        </p>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight text-ink md:text-5xl">
          Gestión de <em className="text-gold-gradient not-italic">productos</em>
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          Crea y edita fichas con variantes 30/50/100 ml y stock por tamaño,
          galería drag &amp; drop, pirámide olfativa y acciones masivas por
          colección. Los productos desactivados no aparecen en la tienda.
        </p>

        {!user ? (
          <div className="mt-10 rounded-[2rem] border border-ink/8 bg-white/85 p-10 text-center shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)]">
            <Layers className="mx-auto h-8 w-8 text-gold-deep" />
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
              No tienes permiso para gestionar el catálogo. Este intento ha
              quedado registrado.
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
            initialTab="productos"
          />
        )}
      </div>
    </div>
  );
}
