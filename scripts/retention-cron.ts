/**
 * CRON DE RETENCIÓN DE DATOS — F&U Perfumes (LFPDPPP §Conservación).
 *
 * Ejecuta la purga de datos expirados y REPORTA a la administración:
 *  · imprime el reporte en consola (para el log del cron),
 *  · registra un evento `privacy.retention_purge` en audit_logs
 *    (visible en el panel → Auditoría),
 *  · si RESEND_API_KEY está configurada, envía el reporte por correo
 *    a ADMIN_EMAIL.
 *
 * Programación semanal (domingo 06:00, America/Mexico_City):
 *   bun run scripts/retention-cron.ts
 *
 * Política aplicada (ver Aviso de Privacidad §Conservación):
 *   · Pedidos: 7 años (obligación fiscal México) → se eliminan después.
 *   · Audit logs: 2 años.
 *   · Sesiones revocadas: se borran al expirar.
 *   · Suscriptores sin actividad: 24 meses → re-permission.
 *   · Cuentas canceladas ARCO: 90 días → anonimización definitiva.
 */
import { purgeExpiredData, writeAuditLog } from "../src/lib/data";
import { sendMail, mailerConfigured } from "../src/lib/mailer";

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com")
    .trim()
    .toLowerCase();

  console.log("[retention] ejecutando purga de datos expirados…");
  const report = await purgeExpiredData();

  const lines = [
    `Purga de retención · ${report.ranAt}`,
    `  Audit logs eliminados:          ${report.auditLogsDeleted}`,
    `  Sesiones revocadas borradas:    ${report.revokedTokensDeleted}`,
    `  Pedidos eliminados (>7 años):   ${report.ordersDeleted}`,
    `  Cuentas anonimizadas:           ${report.usersAnonymized.length}${
      report.usersAnonymized.length ? " → " + report.usersAnonymized.join(", ") : ""
    }`,
    `  Boletín re-permission (>24m):   ${report.subscribersRePermission.length}${
      report.subscribersRePermission.length
        ? " → " + report.subscribersRePermission.slice(0, 10).join(", ") +
          (report.subscribersRePermission.length > 10 ? "…" : "")
        : ""
    }`,
  ];
  console.log(lines.join("\n"));

  // Bitácora permanente del reporte (visible en el panel → Auditoría).
  await writeAuditLog({
    userEmail: adminEmail,
    action: "privacy.retention_purge",
    resource: "cron-semanal",
    details: {
      ranAt: report.ranAt,
      auditLogsDeleted: report.auditLogsDeleted,
      revokedTokensDeleted: report.revokedTokensDeleted,
      ordersDeleted: report.ordersDeleted,
      usersAnonymized: report.usersAnonymized,
      subscribersRePermission: report.subscribersRePermission,
    },
  });

  // Reporte a la administración por correo (si hay proveedor configurado).
  await sendMail({
    to: adminEmail,
    subject: "Reporte semanal de retención de datos · F&U Perfumes",
    html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.7;">
      <h2 style="font-family:Georgia,serif;">Purga de retención · LFPDPPP</h2>
      <pre style="background:#f7f3ec;padding:16px;border-radius:12px;">${lines.join("\n")}</pre>
      <p>Política aplicada: pedidos 7 años · audit logs 2 años · sesiones 30 días · newsletter 24 meses (re-permission) · cuentas canceladas 90 días → anonimización.</p>
    </div>`,
  });

  console.log(
    mailerConfigured()
      ? "[retention] reporte enviado por correo a " + adminEmail
      : `[retention] sin proveedor de correo (RESEND_API_KEY): el reporte quedó en audit_logs y consola.`
  );
}


main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[retention] error:", error);
    process.exit(1);
  });
