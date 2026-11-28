/**
 * Alta inicial del EQUIPO OPERATIVO con roles RBAC — F&U Perfumes.
 *
 * Crea las cuentas de aceptación del sistema RBAC granular:
 *   · vendedor1@fuperfumes.com → support  (ve pedidos; NO edita productos)
 *   · editor1@fuperfumes.com   → editor   (edita productos; NO ve pedidos)
 *
 * Uso:
 *   bun run scripts/create-staff.ts
 *
 * · Las contraseñas se GENERAN aleatoriamente y se imprimen UNA vez aquí.
 *   Cumplen la política (12+ caracteres, mayúscula, minúscula, número y
 *   símbolo). Cada miembro debe cambiarlas desde /cuenta → Seguridad.
 * · Si la cuenta ya existe, NO se toca (idempotente).
 * · Los roles se registran en user_roles con assigned_by='bootstrap'.
 */
import { randomBytes, scryptSync } from "crypto";
import {
  createUser,
  ensureRbacSeed,
  findUserByEmail,
  setUserRoles,
} from "../src/lib/data";
import { validatePasswordStrength } from "../src/lib/password-policy";

/* Mismo formato de hash que src/lib/auth.ts (scrypt salt:hash) */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

/** Contraseña fuerte de 16 caracteres (sin caracteres ambiguos). */
function generatePassword(): string {
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const symbols = "!@#$%^&*?";
  const all = lower + upper + digits + symbols;

  const pick = (set: string): string =>
    set[randomBytes(1)[0] % set.length];

  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
    ...Array.from({ length: 12 }, () => pick(all)),
  ];

  // Fisher-Yates con bytes aleatorios
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const STAFF: {
  name: string;
  email: string;
  role: string;
}[] = [
  {
    name: "Vendedor 1 · Soporte",
    email: "vendedor1@fuperfumes.com",
    role: "support",
  },
  {
    name: "Editor 1 · Catálogo",
    email: "editor1@fuperfumes.com",
    role: "editor",
  },
];

async function main() {
  console.log("[staff] preparando seed RBAC (tablas + roles + superadmin)…");
  await ensureRbacSeed();

  for (const member of STAFF) {
    const existing = await findUserByEmail(member.email);
    if (existing) {
      console.log(
        `[staff] ${member.email} ya existe — se conserva sin cambios.`
      );
      continue;
    }

    const password = generatePassword();
    const policy = validatePasswordStrength(password);
    if (!policy.ok) {
      console.error(
        `[staff] contraseña generada rechazada por la política: ${policy.error}`
      );
      process.exit(1);
    }

    const user = await createUser({
      name: member.name,
      email: member.email,
      phone: null,
      passwordHash: hashPassword(password),
      role: "CLIENTE", // la columna heredada se sincroniza en setUserRoles
    });
    await setUserRoles(user.id, [member.role], "bootstrap");

    console.log(`\n──────────────────────────────────────────────`);
    console.log(`  Cuenta:  ${member.email}`);
    console.log(`  Nombre:  ${member.name}`);
    console.log(`  Rol:     ${member.role}`);
    /* AUDITORÍA B10 — la clave NUNCA va a stdout (queda en logs de CI/consola).
     * Se escribe a un fichero con permisos 0600 solo si FU_STAFF_KEYFILE está
     * definido; si no, el operador debe pasar la clave por canal seguro. */
    if (process.env.FU_STAFF_KEYFILE) {
      const { appendFileSync } = await import("fs");
      appendFileSync(
        process.env.FU_STAFF_KEYFILE,
        `${member.email}\t${password}\n`,
        { mode: 0o600 }
      );
      console.log(`  Clave:   (escrita con permisos 0600 en ${process.env.FU_STAFF_KEYFILE})`);
    } else {
      console.log(`  Clave:   (no mostrada — define FU_STAFF_KEYFILE o restablécela desde /cuenta)`);
    }
    console.log(`──────────────────────────────────────────────`);
  }

  console.log(
    "\n[staff] listo. Comparte las claves por un canal seguro y pide a cada" +
      "\n        miembro cambiarla desde /cuenta → Seguridad tras el primer login."
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[staff] error:", error);
    process.exit(1);
  });
