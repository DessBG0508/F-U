/**
 * Crea (o actualiza) la cuenta de administrador de F&U Perfumes.
 *
 * Uso:
 *   ADMIN_EMAIL=admin@fuperfumes.com ADMIN_PASSWORD='…' bun run scripts/create-admin.ts
 *
 * · La contraseña se toma de .env (ADMIN_PASSWORD). NUNCA se escribe en
 *   el código fuente ni en supabase/schema.sql.
 * · Aplica la política de contraseñas (12+ chars, mayúscula, minúscula,
 *   número y símbolo) y bloquea contraseñas comunes.
 * · El hash impreso al final (HASH:…) sirve para copiarlo a
 *   supabase/schema.sql — la fila insert usa el placeholder :ADMIN_HASH.
 * · El rol ADMIN activa el panel en /cuenta y OBLIGA a configurar 2FA
 *   en el primer inicio de sesión (ver SECURITY.md §2FA).
 */
import { randomBytes, scryptSync } from "crypto";
import { PrismaClient } from "@prisma/client";
import { validatePasswordStrength } from "../src/lib/password-policy";

const db = new PrismaClient();

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com")
  .trim()
  .toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";
const ADMIN_NAME = process.env.ADMIN_NAME ?? "Dirección F&U";

/* Mismo formato de hash que src/lib/auth.ts (scrypt salt:hash) */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function main() {
  if (!ADMIN_PASSWORD) {
    console.error(
      "[admin] ADMIN_PASSWORD no definida en el entorno (.env). " +
        "Sin contraseña nueva no se toca la cuenta. Salida."
    );
    process.exit(1);
  }

  const policy = validatePasswordStrength(ADMIN_PASSWORD);
  if (!policy.ok) {
    console.error(`[admin] contraseña rechazada por la política: ${policy.error}`);
    process.exit(1);
  }

  const existing = await db.user.findUnique({ where: { email: ADMIN_EMAIL } });

  if (existing) {
    await db.user.update({
      where: { email: ADMIN_EMAIL },
      data: { role: "ADMIN", passwordHash: hashPassword(ADMIN_PASSWORD) },
    });
    console.log(`[admin] actualizado: ${ADMIN_EMAIL} (rol ADMIN)`);
  } else {
    await db.user.create({
      data: {
        name: ADMIN_NAME,
        email: ADMIN_EMAIL,
        role: "ADMIN",
        passwordHash: hashPassword(ADMIN_PASSWORD),
      },
    });
    console.log(`[admin] creado: ${ADMIN_EMAIL} (rol ADMIN)`);
  }

  // AUDITORÍA B10 — el hash NUNCA va a stdout (quedaría en logs de consola/CI).
  // Se escribe a fichero con permisos 0600 solo si FU_ADMIN_HASHFILE está definido.
  const row = await db.user.findUnique({
    where: { email: ADMIN_EMAIL },
    select: { passwordHash: true },
  });
  if (process.env.FU_ADMIN_HASHFILE) {
    const { writeFileSync } = await import("fs");
    writeFileSync(
      process.env.FU_ADMIN_HASHFILE,
      `-- placeholder :ADMIN_HASH\n${row?.passwordHash ?? ""}\n`,
      { mode: 0o600 }
    );
    console.log(`[admin] hash escrito con permisos 0600 en ${process.env.FU_ADMIN_HASHFILE}`);
  } else {
    console.log(
      "[admin] hash no mostrado (política B10). Si necesitas el placeholder :ADMIN_HASH" +
        " para supabase/schema.sql, re-ejecuta con FU_ADMIN_HASHFILE=<ruta>."
    );
  }
  console.log(
    "[admin] recuerda: 2FA obligatoria al iniciar sesión y rotar esta contraseña desde /cuenta → Seguridad."
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
