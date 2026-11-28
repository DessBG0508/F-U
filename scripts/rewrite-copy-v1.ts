/**
 * REESCRITURA DE COPIY — solicitudes del cliente (26 nov 2026):
 *
 *  1. SIN COLORES en la presentación: "no creo que a la gente le interese
 *     que diga azul iridiscente" — las descripciones hablan de familias
 *     olfativas / notas / líneas, no del color del líquido o el frasco.
 *     (Se conservan nombres de MATERIAS PRIMAS que usan color en su
 *     denominación: ámbar gris, almizcle blanco, té verde, rosa turca,
 *     pimienta rosa — son notas olfativas reales, no estética.)
 *  2. POSICIONAMIENTO DISTRIBUIDOR: "nosotros no hacemos perfumes, solo
 *     los vendemos" — se elimina "del taller" (imprenta de taller).
 *
 * Actualiza SQLite (Product legacy + CatalogProduct + Collection) y luego
 * empuja a Supabase con scripts/migrate-full-to-supabase.ts (upsert).
 * Uso: bun run scripts/rewrite-copy-v1.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** [antes, después] — reemplazos quirúrgicos sobre frases concretas. */
const PRODUCT_PHRASES: [string, string][] = [
  // kit-signature — solo la línea, sin colores
  [
    "Los tres iconos de la casa en formato 30 ml: AURÉLIA (dorado), SILVER 999 (plata) e IRIS DIAMOND (azul). Tres universos, una firma.",
    "Los tres iconos de la casa en formato 30 ml: AURÉLIA, SILVER 999 e IRIS DIAMOND. Tres universos olfativos, una firma.",
  ],
  // kit-descubrimiento — familias olfativas en vez de colores
  [
    "Cuatro miniaturas de 10 ml para encontrar tu firma: oro, plata, zafiro y rosa perla. El primer paso hacia tu universo olfativo.",
    "Cuatro miniaturas de 10 ml para encontrar tu firma: oriental, amaderado, mineral y floral. El primer paso hacia tu universo olfativo.",
  ],
  // aurelia
  ["y deja tras de sí un rastro dorado de ámbar y vainilla", "y deja tras de sí un rastro envolvente de ámbar y vainilla"],
  // oro-liquido
  ["Luz líquida en frasco: miel dorada, flor de tilo", "Luz líquida en frasco: miel, flor de tilo"],
  // mystique-or
  ["orquídea nocturna e incienso dorado", "orquídea nocturna e incienso resinoso"],
  // silver-999
  ["Un amaderado aromático con acabado cromado.", "Un amaderado aromático de precisión refinada."],
  // cuir-argent
  [
    "Cuero plateado con azafrán y rosa oscura, sostenido por castaña y almizcle. Sofisticación masculina con brillo metálico.",
    "Cuero suave con azafrán y rosa intensa, sostenido por castaña y almizcle. Sofisticación masculina de carácter.",
  ],
  // aqua-mystique
  ["Bruma de laguna turquesa:", "Bruma de laguna al alba:"],
  // deep-blue
  ["Zafiro absoluto: ozono y bergamota sobre pedernal y lavanda gris.", "Frescura absoluta: ozono y bergamota sobre pedernal y lavanda."],
  // bois-noir
  ["Bosque negro al atardecer:", "Bosque al atardecer:"],
  // carbon-royale
  ["Elixir denso de ládan y maderas oscuras con un trazo de oud.", "Elixir denso de ládan y maderas profundas con un trazo de oud."],
];

const COLLECTION_PHRASES: [string, string][] = [
  [
    "Las piezas más recientes del taller: orientales dorados, aceros ahumados y acuáticos iridiscentes de la temporada.",
    "Las piezas más recientes de la selección: orientales envolventes, amaderados de carácter y acuáticos frescos de la temporada.",
  ],
];

function applyPhrases(text: string, phrases: [string, string][]): string | null {
  let out = text;
  let changed = false;
  for (const [from, to] of phrases) {
    if (out.includes(from)) {
      out = out.split(from).join(to);
      changed = true;
    }
  }
  return changed ? out : null;
}

async function main(): Promise<void> {
  let nProd = 0;
  let nCat = 0;

  const products = await db.product.findMany({ select: { id: true, description: true } });
  for (const p of products) {
    const next = applyPhrases(p.description, PRODUCT_PHRASES);
    if (next) {
      await db.product.update({ where: { id: p.id }, data: { description: next } });
      nProd++;
    }
  }

  const catalog = await db.catalogProduct.findMany({ select: { id: true, description: true } });
  for (const p of catalog) {
    const next = applyPhrases(p.description, PRODUCT_PHRASES);
    if (next) {
      await db.catalogProduct.update({ where: { id: p.id }, data: { description: next } });
      nCat++;
    }
  }

  let nCol = 0;
  const cols = await db.collection.findMany({ select: { id: true, description: true } });
  for (const c of cols) {
    const next = applyPhrases(c.description, COLLECTION_PHRASES);
    if (next) {
      await db.collection.update({ where: { id: c.id }, data: { description: next } });
      nCol++;
    }
  }

  console.log(`[copy] products legacy actualizados: ${nProd}`);
  console.log(`[copy] catalog_products actualizados: ${nCat}`);
  console.log(`[copy] collections actualizadas: ${nCol}`);

  // Verificación: ninguna descripción restante debe llevar colores estéticos
  const forbidden = /azul iridis|iridiscente|turquesa|zafiro|\(dorado\)|\(plata\)|\(azul\)|rastro dorado|incienso dorado|miel dorada|cuero plateado|acabado cromado|bosque negro|maderas oscuras|del taller/i;
  const all = [
    ...(await db.product.findMany({ select: { description: true } })),
    ...(await db.catalogProduct.findMany({ select: { description: true } })),
    ...(await db.collection.findMany({ select: { description: true } })),
  ];
  const bad = all.filter((x) => forbidden.test(x.description));
  console.log(bad.length === 0 ? "[copy] ✓ sin colores ni 'taller' en las descripciones" : `[copy] ⚠ pendientes: ${bad.length}`);
  for (const b of bad) console.log("  →", b.description.slice(0, 110));
}

main()
  .catch((e) => {
    console.error("[copy] ERROR:", e.message ?? e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
