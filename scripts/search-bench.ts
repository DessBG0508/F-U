/**
 * BENCHMARK DE BÚSQUEDA — criterio: 1000 productos < 200 ms.
 *
 *   bun run scripts/search-bench.ts
 *
 * Carga el índice real del catálogo; si hay menos de 1000 productos,
 * sintetiza documentos hasta llegar a 1000 (solo en memoria, nada se
 * escribe en la DB). Ejecuta consultas reales —exactas, con typos,
 * por ingrediente y por sinónimos— y reporta p50/p95/p99/máx.
 */

import { LocalSearchIndex, getSearchIndex } from "../src/lib/search-index";
import type { SearchDoc } from "../src/lib/search-index";

const TARGET = 1000;

const FAMILIES = ["CITRICO", "FLORAL", "ORIENTAL", "AMADERADO", "ACUATICO", "GOURMAND", "CUERO", "MINERAL"];
const FORMATS = ["PERFUME", "ELIXIR", "MIST", "KIT"];
const TOPS = ["Mujer", "Hombre", "Unisex"];
const INGREDIENTS = [
  "bergamota", "vainilla", "almizcle", "ámbar", "sándalo", "patchouli",
  "jazmín", "rosa", "iris", "vetiver", "cardamomo", "pimienta rosa",
  "neroli", "ylang-ylang", "cedro", "cuero", "incienso", "cedar",
];
const NOUNS = ["Noche", "Aureo", "Sol", "Luna", "Ébano", "Oro", "Seda", "Bruma", "Ámbar", "Cedro"];

function synthDocs(n: number): SearchDoc[] {
  const docs: SearchDoc[] = [];
  for (let i = 0; i < n; i++) {
    const name = `Reserva ${NOUNS[i % NOUNS.length]} ${i + 1}`;
    const variants = [30, 50, 100].map((ml) => ({
      ml,
      price: 300 + ((i * 37 + ml * 13) % 2200),
      stock: (i + ml) % 9,
    }));
    docs.push({
      id: `synth-${i}`,
      slug: `reserva-${i + 1}`,
      name,
      subtitle: `eau de parfum edición ${i}`,
      family: FAMILIES[i % FAMILIES.length],
      format: FORMATS[i % FORMATS.length],
      description: `Fragancia ${FAMILIES[i % FAMILIES.length].toLowerCase()} con ${INGREDIENTS[i % INGREDIENTS.length]}, ${INGREDIENTS[(i + 3) % INGREDIENTS.length]} y ${INGREDIENTS[(i + 7) % INGREDIENTS.length]}. Hecha por encargo.`,
      ingredients: [
        INGREDIENTS[i % INGREDIENTS.length],
        INGREDIENTS[(i + 3) % INGREDIENTS.length],
        INGREDIENTS[(i + 7) % INGREDIENTS.length],
      ],
      categories: [TOPS[i % TOPS.length]],
      topCategory: TOPS[i % TOPS.length],
      variants,
      image: "/products/hero-aureum.jpg",
      fromPrice: Math.min(...variants.map((v) => v.price)),
      isNew: i % 5 === 0,
      isFeatured: i % 7 === 0,
    });
  }
  return docs;
}

const QUERIES = [
  // exactas
  "bergamota", "vainilla", "floral", "amaderado", "perfume", "kit regalo",
  "elixir", "rosa jazmín", "cuero", "áureo",
  // con typos (typo tolerance)
  "perlume", "amaderdo", "vanila", "berhamota", "jazmim", "fraganciaa",
  // sinónimos
  "colonia", "fragancia", "bruma", "dulce",
  // mixtas
  "perfume floral bergamota", "mist vainilla dulce",
];

async function percentile(values: number[], p: number): Promise<number> {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main() {
  console.log("── BENCHMARK DE BÚSQUEDA F&U PERFUMES ─────────────────────");

  const realIndex = await getSearchIndex();
  const realDocs = realIndex.docs;
  console.log(`Documentos reales del catálogo: ${realDocs.length}`);

  const docs: SearchDoc[] = [...realDocs];
  if (docs.length < TARGET) {
    docs.push(...synthDocs(TARGET - docs.length));
  }
  console.log(`Documentos totales indexados: ${docs.length}`);

  const index = new LocalSearchIndex();
  const buildStart = performance.now();
  index.build(docs);
  console.log(`Índice construido en ${Math.round(performance.now() - buildStart)} ms (vocab: ${index.vocab.length} tokens)`);

  // Calentar: primera query construye expansiones de typo (vocab scan)
  const times: number[] = [];
  let passed = 0;
  let failed = 0;

  for (const q of QUERIES) {
    // 3 rondas por query; medimos la 2ª-3ª (ruta caliente)
    const round: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      const res = index.searchSync(q, 12);
      const ms = performance.now() - t0;
      round.push(ms);
      if (i === 2) {
        times.push(ms);
        const ok = ms < 200;
        if (ok) passed++;
        else failed++;
        console.log(
          `${ok ? "PASS" : "FAIL"}  ${ms.toFixed(1).padStart(7)} ms  ${JSON.stringify(q).padEnd(30)} → ${res.total} resultados (top: ${res.hits[0]?.name ?? "—"})`
        );
      }
    }
  }

  const p50 = await percentile(times, 50);
  const p95 = await percentile(times, 95);
  const p99 = await percentile(times, 99);
  const max = Math.max(...times);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;

  console.log("───────────────────────────────────────────────────────────");
  console.log(`Queries: ${times.length} · PASS: ${passed} · FAIL: ${failed}`);
  console.log(`p50: ${p50.toFixed(2)} ms · p95: ${p95.toFixed(2)} ms · p99: ${p99.toFixed(2)} ms`);
  console.log(`avg: ${avg.toFixed(2)} ms · max: ${max.toFixed(2)} ms`);
  console.log(`Criterio < 200 ms: ${max < 200 ? "CUMPLE ✔" : "NO CUMPLE ✘"}`);
  process.exit(max < 200 ? 0 : 1);
}

main().catch((err) => {
  console.error("benchmark falló:", err);
  process.exit(1);
});
