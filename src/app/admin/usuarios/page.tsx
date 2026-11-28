import { getSessionUser } from "@/lib/auth";
import { isSuperadmin, resolveAccess } from "@/lib/rbac";
import { ShieldOff } from "lucide-react";
import { AdminUsersMatrix } from "@/components/fu/admin-users-matrix";

export const dynamic = "force-dynamic";

/**
 * /admin/usuarios — matriz de asignación de roles (SOLO superadmin).
 * Cualquier otro visitante ve una tarjeta de acceso denegado elegante;
 * el intento queda en la bitácora solo si llega a la API.
 */
export default async function AdminUsuariosPage() {
  const user = await getSessionUser();
  let superadmin = false;

  if (user) {
    try {
      const { roles } = await resolveAccess(user);
      superadmin = isSuperadmin(roles) || user.role === "ADMIN";
    } catch {
      superadmin = false;
    }
  }

  return (
    <div className="fu-grain min-h-screen pb-20 pt-[104px]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <p className="kicker text-[9px] text-gold-deep">
          Control de acceso · RBAC
        </p>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight text-ink md:text-5xl">
          Gestión de <em className="text-gold-gradient not-italic">roles</em>
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          Asigna o revoca roles del equipo operativo. Los cambios aplican al
          instante (caché de permisos: 30 s) y cada movimiento queda registrado
          en la bitácora de auditoría.
        </p>

        {!user ? (
          <div className="mt-10 rounded-[2rem] border border-ink/8 bg-white/85 p-10 text-center shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)]">
            <ShieldOff className="mx-auto h-8 w-8 text-gold-deep" />
            <p className="mt-4 font-serif text-xl italic text-ink">
              Inicia sesión para continuar
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              Esta área está reservada al superadministrador de F&U.
            </p>
            <a
              href="/cuenta"
              className="focusable mt-6 inline-flex h-11 items-center rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl"
            >
              Ir a mi cuenta
            </a>
          </div>
        ) : !superadmin ? (
          <div className="mt-10 rounded-[2rem] border border-destructive/25 bg-destructive/5 p-10 text-center">
            <ShieldOff className="mx-auto h-8 w-8 text-destructive" />
            <p className="mt-4 font-serif text-xl italic text-ink">
              Acceso denegado
            </p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              Solo el superadministrador puede gestionar roles del equipo. Este
              intento ha quedado registrado.
            </p>
            <a
              href="/cuenta"
              className="focusable mt-6 inline-flex h-11 items-center rounded-full border border-ink/15 bg-white px-6 text-[13px] font-medium text-ink hover:border-gold"
            >
              Volver a mi cuenta
            </a>
          </div>
        ) : (
          <AdminUsersMatrix adminEmail={user.email} />
        )}
      </div>
    </div>
  );
}
