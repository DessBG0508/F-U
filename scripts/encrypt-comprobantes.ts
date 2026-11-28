/**
 * Migración B5 — re-cifra comprobantes en plaintext con AES-256-GCM.
 * Idempotente: solo toca valores que no empiezan con el prefijo "pi1.".
 * Uso: bun run scripts/encrypt-comprobantes.ts
 */
import { PrismaClient } from "@prisma/client";
import { decryptPII, encryptPII, isEncryptedPII } from "../src/lib/pii-crypto";

const db = new PrismaClient();

async function main() {
  const rows = await db.payment.findMany({
    where: { comprobanteUrl: { not: null } },
    select: { id: true, comprobanteUrl: true },
  });

  let encrypted = 0;
  let already = 0;
  let legacy = 0;

  for (const row of rows) {
    const value = row.comprobanteUrl;
    if (!value) continue;
    if (isEncryptedPII(value)) {
      already += 1;
      continue;
    }
    // Verificar que el plaintext es un data URL legible antes de cifrar.
    if (!value.startsWith("data:")) {
      console.warn(`  #${row.id}: valor no reconocido (${value.slice(0, 30)}…), se omite`);
      continue;
    }
    await db.payment.update({
      where: { id: row.id },
      data: { comprobanteUrl: encryptPII(value) },
    });
    // Verificación roundtrip inmediata.
    const check = await db.payment.findUnique({
      where: { id: row.id },
      select: { comprobanteUrl: true },
    });
    const roundtrip = decryptPII(check?.comprobanteUrl ?? "");
    if (roundtrip !== value) {
      console.error(`  ✗ #${row.id}: roundtrip FALLÓ — sin cambios?`);
      process.exit(1);
    }
    encrypted += 1;
    legacy += 1;
  }

  console.log(
    `Comprobantes: ${rows.length} totales | cifrados ahora: ${encrypted} | ya cifrados: ${already}`
  );
}

main()
  .catch((e) => {
    console.error("ERROR:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
