/**
 * MOTOR DE BÚSQUEDA — F&U Perfumes · Escalabilidad Sephora-grade.
 *
 * Índice en memoria (típado, sin dependencias) que reemplaza el barrido
 * por petición contra la DB:
 *  · Documentos cargados una vez y cacheados (namespace "search", TTL
 *    5 min, invalidado por invalidateCatalogCache al mutar el catálogo).
 *  · Typo tolerance: Damerau-Levenshtein sobre el vocabulario del
 *    catálogo (distancia 1 para 4-7 chars, 2 para 8+).
 *  · Sinónimos ES: perfume = fragancia = colonia, elixir = extra
 *    intenso, dulce = gourmand… (búsqueda por intención).
 *  · Búsqueda por INGREDIENTE: "bergamota" → todos los perfumes con
 *    bergamota en su pirámide olfativa (campo notas, peso alto).
 *  · FACETS: familia · formato · categoría · rangos de precio.
 *  · Autocomplete: prefijos con boost en nombre (navbar).
 *
 * Rendimiento objetivo: 1000 productos < 200 ms (scripts/search-bench.ts).
 * Con catálogo mayor o multi-región, SEARCH_ENGINE cambia a Meilisearch
 * definiendo MEILI_HOST + MEILI_API_KEY (adaptador REST incluido abajo,
 * misma interfaz, typo tolerance y facets nativos).
 */

import { normalizeText } from "@/lib/types";
import type { CatalogSearchHit } from "@/lib/types";
import { CACHE_TTL, cacheNamespaceVersion, getOrSet } from "@/lib/cache";
import { db } from "@/lib/db";

/* =====================================================================
 * DOCUMENTOS
 * ===================================================================== */

export type SearchDoc = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  family: string;
  format: string;
  description: string;
  ingredients: string[];
  categories: string[]; // ruta completa de nombres ("Mujer > Floral")
  topCategory: string; // Mujer | Hombre | Unisex | Kits
  variants: { ml: number; price: number; stock: number }[];
  image: string;
  fromPrice: number;
  isNew: boolean;
  isFeatured: boolean;
};

export type SearchFacets = {
  familia: Record<string, number>;
  formato: Record<string, number>;
  categoria: Record<string, number>;
  precio: { label: string; from: number; to: number | null; count: number }[];
};

export type SearchResponse = {
  hits: CatalogSearchHit[];
  total: number;
  facets: SearchFacets | null;
  tookMs: number;
  engine: "local" | "meilisearch";
};

export interface SearchEngine {
  search(q: string, limit?: number, opts?: { autocomplete?: boolean }): Promise<SearchResponse>;
}

/* =====================================================================
 * PESOS DE CAMPOS
 * ===================================================================== */

const FIELD_WEIGHTS: Record<string, number> = {
  nombre: 10,
  notas: 6, // ingredientes de la pirámide olfativa
  familia: 5,
  categoria: 4,
  formato: 3,
  descripcion: 1,
};

const FIELD_BOOST_PREFIX = 0.6; // coincide como prefijo de palabra
const FIELD_PENALTY_TYPO = 0.55; // coincidió por corrección de typo

/* =====================================================================
 * SINÓNIMOS (ES) — se expanden en AMBOS sentidos dentro del grupo
 * ===================================================================== */

const SYNONYM_GROUPS: string[][] = [
  ["perfume", "fragancia", "colonia"],
  ["elixir", "intenso", "extra"],
  ["mist", "bruma"],
  ["kit", "set", "cofre"],
  ["regalo", "detalles", "obsequio"],
  ["dulce", "gourmand", "vanilla", "vainilla"],
  ["amaderado", "lenoso", "madera"],
  ["oriental", "especiado", "ambar"],
  ["citrico", "fresco", "agrumas", "bergamota"],
  ["floral", "flores"],
  ["acuatico", "marino", "oceano"],
  ["cuero", "cuir", "leather"],
  ["mineral", "piedra"],
  ["duracion", "fijacion", "larga"],
  ["proyeccion", "silage", "rastro"],
];

const SYNONYMS: Map<string, string[]> = (() => {
  const m = new Map<string, string[]>();
  for (const group of SYNONYM_GROUPS) {
    for (const w of group) {
      m.set(w, [...group.filter((g) => g !== w)]);
    }
  }
  return m;
})();

function tokenize(s: string): string[] {
  return normalizeText(s)
    .split(/[^a-z0-9ñ]+/i)
    .map((t) => t.toLowerCase())
    .filter((t) => t.length > 0);
}

/* =====================================================================
 * DISTANCIA DAMERAU-LEVENSHTEIN con corte temprano
 * ===================================================================== */

function damLev(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prevPrev: Int32Array | null = null;
  let prev = new Int32Array(n + 1);
  let curr = new Int32Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1) {
        if (a.charCodeAt(i - 2) === b.charCodeAt(j - 1) && ca === b.charCodeAt(j - 2)) {
          v = Math.min(v, (prevPrev as Int32Array)[j - 2] + 1);
        }
      }
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1; // poda: la fila ya supera el máximo
    prevPrev = prev;
    prev = curr;
    curr = new Int32Array(n + 1);
  }
  return prev[n];
}

function maxDistance(len: number): number {
  if (len <= 3) return 0; // typos solo con tokens de 4+ caracteres
  if (len <= 7) return 1;
  return 2;
}

/* =====================================================================
 * ÍNDICE LOCAL
 * ===================================================================== */

type IndexedDoc = SearchDoc & {
  fields: Record<string, string>; // haystacks normalizados por campo
};

export class LocalSearchIndex {
  docs: IndexedDoc[] = [];
  vocab: string[] = []; // tokens únicos de campos indexables

  build(docs: SearchDoc[]): void {
    this.docs = docs.map((d) => ({
      ...d,
      fields: {
        nombre: normalizeText(`${d.name} ${d.subtitle}`),
        familia: normalizeText(d.family),
        formato: normalizeText(d.format),
        notas: normalizeText(d.ingredients.join(" ")),
        descripcion: normalizeText(d.description),
        categoria: normalizeText(d.categories.join(" ")),
      },
    }));
    const vocabSet = new Set<string>();
    for (const d of this.docs) {
      for (const field of ["nombre", "notas", "familia", "formato", "categoria"]) {
        for (const t of tokenize(d.fields[field])) {
          if (t.length >= 3) vocabSet.add(t);
        }
      }
    }
    this.vocab = [...vocabSet];
  }

  /** Corrige typos de un token contra el vocabulario. */
  correctToken(token: string): string[] {
    if (token.length < 4) return [];
    const max = maxDistance(token.length);
    if (max === 0) return [];
    const lenLow = token.length - max;
    const lenHigh = token.length + max;
    const found: { w: string; d: number }[] = [];
    for (const w of this.vocab) {
      if (w.length < lenLow || w.length > lenHigh) continue;
      const d = damLev(token, w, max);
      if (d <= max) found.push({ w, d });
    }
    found.sort((a, b) => a.d - b.d);
    return found.slice(0, 3).map((f) => f.w);
  }

  /** Alternativas por token de consulta: [token, sinónimos…, typos…]. */
  expandQuery(tokens: string[]): string[][] {
    return tokens.map((t) => {
      const alts = new Set<string>([t]);
      for (const s of SYNONYMS.get(t) ?? []) alts.add(s);
      for (const c of this.correctToken(t)) alts.add(c);
      return [...alts];
    });
  }

  /** Puntúa un doc contra las alternativas por token de la consulta. */
  private scoreDoc(doc: IndexedDoc, altTokens: string[][], isLastToken: boolean[]): {
    score: number;
    matched: Set<string>;
  } | null {
    let total = 0;
    const matched = new Set<string>();
    for (let ti = 0; ti < altTokens.length; ti++) {
      let best = 0;
      let bestField = "";
      for (const alt of altTokens[ti]) {
        const isTypo = alt !== altTokens[ti][0];
        const penalty = isTypo ? FIELD_PENALTY_TYPO : 1;
        for (const [field, hay] of Object.entries(doc.fields)) {
          const w = FIELD_WEIGHTS[field];
          if (hay.includes(alt)) {
            const score = w * penalty;
            if (score > best) {
              best = score;
              bestField = field;
            }
          } else if (isLastToken[ti] && alt.length >= 3) {
            // Autocomplete: prefijo de palabra en el campo
            const words = hay.split(/\s+/);
            if (words.some((word) => word.startsWith(alt))) {
              const score = w * FIELD_BOOST_PREFIX * penalty;
              if (score > best) {
                best = score;
                bestField = field;
              }
            }
          }
        }
      }
      if (best === 0) return null; // TODOS los tokens deben coincidir
      total += best;
      matched.add(bestField);
    }
    // Desempates: novedades y destacados ligeramente arriba
    if (doc.isFeatured) total += 0.5;
    if (doc.isNew) total += 0.25;
    return { score: total, matched };
  }

  searchSync(q: string, limit = 12, opts?: { autocomplete?: boolean }): SearchResponse {
    const started = performance.now();
    const tokens = tokenize(q).slice(0, 6);
    if (tokens.length === 0) {
      return { hits: [], total: 0, facets: null, tookMs: 0, engine: "local" };
    }

    const altTokens = this.expandQuery(tokens);
    const isLastToken = tokens.map((_, i) => i === tokens.length - 1);

    const scored: { doc: IndexedDoc; score: number; matched: Set<string> }[] = [];
    for (const doc of this.docs) {
      const r = this.scoreDoc(doc, altTokens, isLastToken);
      if (r) scored.push({ doc, score: r.score, matched: r.matched });
    }
    scored.sort((a, b) => b.score - a.score);

    const top = scored.slice(0, limit);
    const hits: CatalogSearchHit[] = top.map(({ doc, matched }) => ({
      id: doc.id,
      slug: doc.slug,
      name: doc.name,
      subtitle: doc.subtitle,
      family: doc.family,
      format: doc.format,
      image: doc.image,
      fromPrice: doc.fromPrice,
      variants: doc.variants,
      matchedIn: [...matched],
    }));

    const facets = computeFacets(scored.map((s) => s.doc));
    return {
      hits,
      total: scored.length,
      facets,
      tookMs: Math.round((performance.now() - started) * 100) / 100,
      engine: "local",
    };
  }
}

/* =====================================================================
 * FACETS sobre el conjunto de resultados
 * ===================================================================== */

export function computeFacets(docs: SearchDoc[]): SearchFacets {
  const familia: Record<string, number> = {};
  const formato: Record<string, number> = {};
  const categoria: Record<string, number> = {};
  const prices: number[] = [];

  for (const d of docs) {
    if (d.family) familia[d.family] = (familia[d.family] ?? 0) + 1;
    if (d.format) formato[d.format] = (formato[d.format] ?? 0) + 1;
    if (d.topCategory) categoria[d.topCategory] = (categoria[d.topCategory] ?? 0) + 1;
    if (Number.isFinite(d.fromPrice) && d.fromPrice > 0) prices.push(d.fromPrice);
  }

  // 4 buckets de precio sobre el rango de resultados (etiquetas MXN).
  const precio: SearchFacets["precio"] = [];
  if (prices.length > 0) {
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    if (max === min) {
      precio.push({ label: `≈ ${min}`, from: min, to: null, count: prices.length });
    } else {
      const step = (max - min) / 4;
      for (let i = 0; i < 4; i++) {
        const from = Math.round(min + step * i);
        const to = i === 3 ? null : Math.round(min + step * (i + 1));
        const count = prices.filter((p) =>
          i === 3 ? p >= from : p >= from && p < (to as number)
        ).length;
        precio.push({
          label: i === 3 ? `${from}+` : `${from}–${to}`,
          from,
          to,
          count,
        });
      }
    }
  }

  return { familia, formato, categoria, precio };
}

/* =====================================================================
 * CARGA DE DOCUMENTOS (cacheada en namespace "search")
 * ===================================================================== */

async function loadSearchDocs(): Promise<SearchDoc[]> {
  const rows = await db.catalogProduct.findMany({
    where: { isActive: true },
    include: {
      variants: true,
      images: true,
      notes: true,
      category: { include: { parent: true } },
    },
  });

  return rows.map((p) => {
    const variants = [...p.variants]
      .sort((a, b) => a.sizeMl - b.sizeMl)
      .map((v) => ({ ml: v.sizeMl, price: v.price, stock: v.stock }));
    const primary =
      p.images.find((i) => i.isPrimary) ??
      [...p.images].sort((a, b) => a.sortOrder - b.sortOrder)[0];
    const catPath = [p.category.parent?.name, p.category.name].filter(Boolean) as string[];
    const topSlug = p.category.parent?.slug ?? p.category.slug;
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      subtitle: p.subtitle,
      family: p.family,
      format: p.format,
      description: p.description,
      ingredients: p.notes.map((n) => n.ingredient),
      categories: catPath,
      topCategory:
        topSlug === "mujer"
          ? "Mujer"
          : topSlug === "hombre"
            ? "Hombre"
            : topSlug === "unisex"
              ? "Unisex"
              : "Kits",
      variants,
      image: primary?.url ?? "/products/hero-aureum.jpg",
      fromPrice: Math.min(...variants.map((v) => v.price), Infinity) || 0,
      isNew: p.isNew,
      isFeatured: p.isFeatured,
    } satisfies SearchDoc;
  });
}

/**
 * Índice singleton — los DOCS se cachean (JSON-safe), pero la instancia
 * con métodos se reconstruye solo cuando cambia la versión del namespace
 * (invalidación al mutar catálogo) o el contenido de los docs (TTL).
 * Motivo: la caché serializa por JSON — una instancia de clase perdería
 * sus métodos al leerla (bug corregido).
 */
let cachedIndex: { version: number; fingerprint: string; index: LocalSearchIndex } | null = null;

export async function getSearchIndex(): Promise<LocalSearchIndex> {
  const docs = await getOrSet<SearchDoc[]>("search", "docs", CACHE_TTL.search, loadSearchDocs);
  const fingerprint = `${docs.length}:${docs[0]?.id ?? ""}:${docs[docs.length - 1]?.id ?? ""}`;
  const version = cacheNamespaceVersion("search");

  if (cachedIndex && cachedIndex.version === version && cachedIndex.fingerprint === fingerprint) {
    return cachedIndex.index;
  }
  const index = new LocalSearchIndex();
  index.build(docs);
  cachedIndex = { version, fingerprint, index };
  return index;
}

const localEngine: SearchEngine = {
  async search(q, limit = 12, opts) {
    const index = await getSearchIndex();
    return index.searchSync(q, limit, opts);
  },
};

/* =====================================================================
 * ADAPTADOR MEILISEARCH (REST, sin SDK) — activación con env vars:
 *   MEILI_HOST=https://search.mi-dominio.com
 *   MEILI_API_KEY=…            (clave de búsqueda; la admin solo p/ sync)
 * Index "products": facets family/format/topCategory, typo nativo,
 * sinónimos configurables en el dashboard de Meilisearch.
 * ===================================================================== */

const MEILI_HOST = (process.env.MEILI_HOST ?? "").replace(/\/+$/, "");
const MEILI_KEY = process.env.MEILI_API_KEY ?? "";
const MEILI_INDEX = process.env.MEILI_INDEX ?? "products";

class MeiliSearchBackend implements SearchEngine {
  engine = "meilisearch" as const;

  async search(q: string, limit = 12): Promise<SearchResponse> {
    const started = performance.now();
    try {
      const res = await fetch(`${MEILI_HOST}/indexes/${MEILI_INDEX}/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${MEILI_KEY}`,
        },
        body: JSON.stringify({
          q,
          limit,
          facets: ["family", "format", "topCategory"],
        }),
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Meilisearch ${res.status}`);
      const json = (await res.json()) as {
        hits: Record<string, unknown>[];
        estimatedTotalHits: number;
        facetDistribution?: Record<string, Record<string, number>>;
      };
      const hits: CatalogSearchHit[] = json.hits.map((h) => {
        const variants = (h.variants as SearchDoc["variants"]) ?? [];
        return {
          id: String(h.id),
          slug: String(h.slug),
          name: String(h.name),
          subtitle: String(h.subtitle ?? ""),
          family: String(h.family ?? ""),
          format: String(h.format ?? ""),
          image: String(h.image ?? "/products/hero-aureum.jpg"),
          fromPrice: Number(h.fromPrice ?? 0),
          variants,
          matchedIn: [], // Meilisearch devuelve _formatted si se pide
        };
      });
      const fd = json.facetDistribution ?? {};
      return {
        hits,
        total: json.estimatedTotalHits ?? hits.length,
        facets: {
          familia: fd.family ?? {},
          formato: fd.format ?? {},
          categoria: fd.topCategory ?? {},
          precio: [], // el bucketing de precio se hace localmente si se necesita
        },
        tookMs: Math.round((performance.now() - started) * 100) / 100,
        engine: "meilisearch",
      };
    } catch (error) {
      console.warn("[search] Meilisearch falló, fallback local:", error);
      return localEngine.search(q, limit);
    }
  }
}

/** Motor activo: Meilisearch si está configurado; local por defecto. */
export const SEARCH_ENGINE: SearchEngine =
  MEILI_HOST && MEILI_KEY ? new MeiliSearchBackend() : localEngine;

/**
 * Sincroniza el índice a Meilisearch (llamar tras mutar el catálogo
 * desde /admin; fire-and-forget, no bloquea la respuesta).
 * Requiere MEILI_ADMIN_KEY para escritura.
 */
export async function syncSearchIndexToMeili(): Promise<boolean> {
  const host = MEILI_HOST;
  const adminKey = process.env.MEILI_ADMIN_KEY;
  if (!host || !adminKey) return false;
  try {
    const docs = await loadSearchDocs();
    await fetch(`${host}/indexes/${MEILI_INDEX}/documents`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-ndjson",
        Authorization: `Bearer ${adminKey}`,
      },
      body: docs.map((d) => JSON.stringify(d)).join("\n"),
      signal: AbortSignal.timeout(10_000),
    });
    return true;
  } catch (error) {
    console.warn("[search] sync a Meilisearch falló:", error);
    return false;
  }
}
