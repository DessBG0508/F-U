/**
 * Bitácora de auditoría — F&U Perfumes.
 *
 * Registra TODAS las acciones de administración y los eventos de
 * autenticación relevantes en la tabla audit_logs (ver SECURITY.md).
 * Una auditoría que falla NO debe romper la acción principal:
 * los errores se registran en consola y siguen.
 */

import { clientIp, clientUserAgent } from "@/lib/rate-limit";
import { writeAuditLog } from "@/lib/data";

export const AUDIT_ACTIONS = {
  authLogin: "auth.login",
  authLoginFailed: "auth.login_failed",
  authRegister: "auth.register",
  authLogout: "auth.logout",
  auth2faEnrolled: "auth.2fa_enrolled",
  authPasswordChanged: "auth.password_changed",
  authPasswordChangeFailed: "auth.password_change_failed",
  adminOrderUpdated: "admin.order_updated",
  adminProductCreated: "admin.product_created",
  adminProductUpdated: "admin.product_updated",
  adminProductDeleted: "admin.product_deleted",
  adminSettingsUpdated: "admin.settings_updated",
  adminSettingsKeyUpdated: "admin.settings_key_updated",
  adminBannerCreated: "admin.banner_created",
  adminBannerUpdated: "admin.banner_updated",
  adminBannerDeleted: "admin.banner_deleted",
  adminImageUploaded: "admin.image_uploaded",
  adminUserCreated: "admin.user_created",
  adminUserUpdated: "admin.user_updated",
  adminUserDeleted: "admin.user_deleted",
  adminRolesAssigned: "admin.roles_assigned",
  adminUserBlocked: "admin.user_blocked",
  adminUserUnblocked: "admin.user_unblocked",
  adminPaymentMethodCreated: "admin.payment_method_created",
  adminPaymentMethodUpdated: "admin.payment_method_updated",
  adminPaymentMethodDeleted: "admin.payment_method_deleted",
  paymentInstructionsSent: "payment.instructions_sent",
  paymentComprobanteUploaded: "payment.comprobante_uploaded",
  paymentValidated: "payment.validated",
  paymentRejected: "payment.rejected",
  rbacAccessDenied: "rbac.access_denied",
} as const;

export type AuditInput = {
  action: string;
  userId?: string | null;
  userEmail?: string | null;
  role?: string | null; // rol RBAC efectivo del actor (sistema RBAC)
  resource?: string | null;
  details?: unknown;
  req?: Request;
};

export async function audit(input: AuditInput): Promise<void> {
  try {
    // El rol del actor viaja dentro de details: audit_logs no cambia de
    // esquema y el panel puede filtrar por él (user_id, role, action).
    const role = input.role ?? null;
    const details =
      role === null
        ? input.details
        : {
            role,
            ...(input.details && typeof input.details === "object"
              ? (input.details as Record<string, unknown>)
              : input.details !== undefined && input.details !== null
                ? { valor: input.details }
                : {}),
          };
    await writeAuditLog({
      userId: input.userId ?? null,
      userEmail: input.userEmail ?? null,
      action: input.action,
      resource: input.resource ?? null,
      details: details ?? null,
      ip: input.req ? clientIp(input.req) : null,
      userAgent: input.req ? clientUserAgent(input.req) : null,
    });
  } catch (error) {
    console.error("[audit] no se pudo registrar el evento:", error);
  }
}
