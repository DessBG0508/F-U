/**
 * Utilidad operativa (solo servidor): imprime el código TOTP vigente de
 * un usuario para pruebas y respuesta a incidentes.
 *
 * Uso:  bun run scripts/totp-code.ts [correo]
 *       (por defecto: admin@fuperfumes.com)
 *
 * Requiere AUTH_SECRET en .env (el secreto TOTP está cifrado con él).
 * NO exponer este script en producción sin proteger el servidor.
 */
import { PrismaClient } from "@prisma/client";
import { decryptSecret, currentTotpCode } from "../src/lib/totp";

const db = new PrismaClient();

async function main() {
  const email = (process.argv[2] ?? "admin@fuperfumes.com").toLowerCase();
  const user = await db.user.findUnique({ where: { email } });

  if (!user || !user.totpSecret) {
    console.error(`[totp] ${email} no tiene 2FA configurada.`);
    process.exit(1);
  }

  const secret = decryptSecret(user.totpSecret);
  if (!secret) {
    console.error(
      "[totp] no se pudo descifrar el secreto — ¿cambió AUTH_SECRET? " +
        "El usuario deberá reconfigurar el 2FA (reset del secreto)."
    );
    process.exit(1);
  }

  const code = currentTotpCode(secret);
  const secs = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log(`${code} (válido ~${secs}s)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
