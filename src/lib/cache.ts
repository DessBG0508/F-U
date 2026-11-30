/**
 * Capa de CACHÉ unificada — F&U Perfumes · Escalabilidad Sephora-grade.
 *
 * Dos backends intercambiables con la misma API:
 *
 *  · upstash — Redis vía REST API (Upstash free tier). Se activa con:
 *        UPSTASH_REDIS_REST_URL=https://…upstash.io
 *        UPSTASH_REDIS_REST_TOKEN=AXX…
 *    Ideal para multi-instancia/serverless: contadores de rate limiting,
 *    sesiones y settings compartidos entre todas las instancias.
 *
 *  · memory — Map en proceso con TTL y barrido perezoso (por defecto).
 *    Cero dependencias y latencia ~0; suficiente para un solo nodo.
 *
 * Namespaces con estadísticas hit/miss (expuestas en /api/health para
 * verificar el criterio "cache hit ratio > 80%"):
 *   settings  → CMS completo   (TTL 10 min, invalidado al escribir)
 *   products  → catálogo       (TTL 5 min, invalidado al mutar)
 *   search    → índice de búsqueda (TTL 5 min, invalidado al mutar)
 *   sessions  → sesiones y sid revocados
 *   ratelimit → contadores deslizantes
 *   misc      → usos puntuales
 *
 * Invalidación por namespace con versionado (Upstash: contador INCR por
 * namespace; memoria: limpieza del Map). Los valores viejos caducan solos
 * por TTL, así el versionado no necesita SCAN (no soportado en REST free).
 */

/* =====================================================================
 * CONFIGURACIÓN DEL BACKEND
 * ===================================================================== */

const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL ?? "").replace(/\/+$/, "");
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
export const CACHE_BACKEND: "upstash" | "memory" =
  UPSTASH_URL && UPSTASH_TOKEN ? "upstash" : "memory";

export const CACHE_TTL = {
  /* 10 min (antes 1 h) — el backend memory invalida SOLO en el proceso que
   * muta: en Vercel /admin y / corren en lambdas distintas y sin Upstash la
   * invalidación no cruza instancias. Con renders por petición, este TTL es
   * el techo de frescura del CMS (settings, banners, métodos de pago) en el
   * storefront. 10 min acota el desfase sin pasar del pooler. */
  settings: 10 * 60 * 1000,
  products: 5 * 60 * 1000, // 5 minutos — invalidada al mutar catálogo
  search: 5 * 60 * 1000, // índice de búsqueda reconstruido cada 5 min
  session: 2 * 60 * 1000, // snapshot de sesión (revalida contra DB cada 2 min)
  revocation: 24 * 60 * 60 * 1000, // sid revocado — vence con la sesión
} as const;

export type CacheNamespace =
  | "settings"
  | "products"
  | "search"
  | "sessions"
  | "ratelimit"
  | "misc";

/* =====================================================================
 * ESTADÍSTICAS hit/miss (locales al proceso; con Redis son por instancia)
 * ===================================================================== */

type NsStats = { hits: number; misses: number; writes: number; invalidations: number };

const stats = new Map<CacheNamespace, NsStats>();
const VERSIONS = new Map<CacheNamespace, number>();

function nsStats(ns: CacheNamespace): NsStats {
  let s = stats.get(ns);
  if (!s) {
    s = { hits: 0, misses: 0, writes: 0, invalidations: 0 };
    stats.set(ns, s);
  }
  return s;
}

export type CacheStats = {
  backend: "upstash" | "memory";
  entriesMemory: number;
  namespaces: Record<string, NsStats & { hitRatio: number; version: number }>;
  overall: { hits: number; misses: number; hitRatio: number };
};

export function cacheStats(): CacheStats {
  const namespaces: CacheStats["namespaces"] = {};
  let hits = 0;
  let misses = 0;
  for (const [ns, s] of stats) {
    const total = s.hits + s.misses;
    namespaces[ns] = {
      ...s,
      hitRatio: total === 0 ? 0 : Math.round((s.hits / total) * 1000) / 1000,
      version: VERSIONS.get(ns) ?? 0,
    };
    hits += s.hits;
    misses += s.misses;
  }
  const total = hits + misses;
  return {
    backend: CACHE_BACKEND,
    entriesMemory: memory.size,
    namespaces,
    overall: {
      hits,
      misses,
      hitRatio: total === 0 ? 0 : Math.round((hits / total) * 1000) / 1000,
    },
  };
}

/* =====================================================================
 * BACKEND MEMORIA (LRU perezoso con TTL)
 * ===================================================================== */

type MemEntry = { value: string; expiresAt: number; touched: number };
const memory = new Map<string, MemEntry>();
const MAX_ENTRIES = 50_000;
let lastSweep = 0;

function memSweep(now: number): void {
  if (now - lastSweep < 30_000 && memory.size <= MAX_ENTRIES) return;
  lastSweep = now;
  for (const [k, e] of memory) {
    if (e.expiresAt <= now) memory.delete(k);
  }
  // Evicción LRU si aún desborda.
  if (memory.size > MAX_ENTRIES) {
    const sorted = [...memory.entries()].sort((a, b) => a[1].touched - b[1].touched);
    for (let i = 0; i < sorted.length - MAX_ENTRIES; i++) memory.delete(sorted[i][0]);
  }
}

function memKey(ns: CacheNamespace, key: string, version: number): string {
  return `v${version}:${ns}:${key}`;
}

/* =====================================================================
 * BACKEND UPSTASH (REST, sin SDK: fetch puro)
 * ===================================================================== */

async function upstashCommand(args: (string | number)[]): Promise<unknown> {
  const res = await fetch(UPSTASH_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(2500), // nunca bloquear el request >2.5 s
  });
  if (!res.ok) throw new Error(`Upstash REST ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(`Upstash: ${json.error}`);
  return json.result;
}

async function upstashPipeline(
  commands: (string | number)[][]
): Promise<(unknown | Error)[]> {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`Upstash REST pipeline ${res.status}`);
  const rows = (await res.json()) as { result?: unknown; error?: string }[];
  return rows.map((r) => (r.error ? new Error(r.error) : (r.result ?? null)));
}

/**
 * Con Upstash el versionado por namespace evita SCAN/KEYS.
 * El contador se refresca desde Redis cada 5 s: así, cuando la instancia
 * A invalida `settings`, la instancia B ve la versión nueva en ≤5 s
 * (independencia entre nodos sin costo por request).
 */
const VERSION_TTL_MS = 5_000;
const versionAt = new Map<CacheNamespace, number>();

async function upstashVersion(ns: CacheNamespace): Promise<number> {
  const cached = VERSIONS.get(ns);
  const at = versionAt.get(ns) ?? 0;
  if (cached !== undefined && Date.now() - at < VERSION_TTL_MS) return cached;
  try {
    const v = (await upstashCommand(["get", `fu:ver:${ns}`])) as number | string | null;
    const n = typeof v === "number" ? v : Number(v ?? 0) || 0;
    // Si Redis tiene una versión más nueva que la local (otra instancia
    // invalidó), adoptarla siempre.
    const merged = Math.max(n, cached ?? 0);
    VERSIONS.set(ns, merged);
    versionAt.set(ns, Date.now());
    return merged;
  } catch {
    if (cached !== undefined) return cached;
    VERSIONS.set(ns, 0);
    versionAt.set(ns, Date.now());
    return 0;
  }
}

/* =====================================================================
 * API PÚBLICA
 * ===================================================================== */

/** Lee un valor (JSON). Devuelve null si no existe o expiró. */
export async function cacheGet<T>(ns: CacheNamespace, key: string): Promise<T | null> {
  const s = nsStats(ns);
  try {
    if (CACHE_BACKEND === "upstash") {
      const version = await upstashVersion(ns);
      const raw = (await upstashCommand(["get", `fu:v${version}:${ns}:${key}`])) as
        | string
        | null;
      if (raw === null || raw === undefined) {
        s.misses += 1;
        return null;
      }
      s.hits += 1;
      return JSON.parse(raw) as T;
    }
    const now = Date.now();
    memSweep(now);
    const entry = memory.get(memKey(ns, key, VERSIONS.get(ns) ?? 0));
    if (!entry || entry.expiresAt <= now) {
      if (entry) memory.delete(memKey(ns, key, VERSIONS.get(ns) ?? 0));
      s.misses += 1;
      return null;
    }
    entry.touched = now;
    s.hits += 1;
    return JSON.parse(entry.value) as T;
  } catch (error) {
    console.warn(`[cache] get ${ns}:${key} falló (fail-open):`, error);
    s.misses += 1;
    return null;
  }
}

/** Escribe un valor con TTL. */
export async function cacheSet(
  ns: CacheNamespace,
  key: string,
  value: unknown,
  ttlMs: number
): Promise<void> {
  const s = nsStats(ns);
  try {
    const raw = JSON.stringify(value);
    if (CACHE_BACKEND === "upstash") {
      const version = await upstashVersion(ns);
      await upstashCommand([
        "set",
        `fu:v${version}:${ns}:${key}`,
        raw,
        "px",
        Math.max(1000, Math.min(ttlMs, 2 ** 31 - 1)),
      ]);
    } else {
      const now = Date.now();
      memSweep(now);
      memory.set(memKey(ns, key, VERSIONS.get(ns) ?? 0), {
        value: raw,
        expiresAt: now + ttlMs,
        touched: now,
      });
    }
    s.writes += 1;
  } catch (error) {
    console.warn(`[cache] set ${ns}:${key} falló (fail-open):`, error);
  }
}

/**
 * getOrSet — patrón principal: lee de caché; si es miss, computa con
 * la función `compute`, guarda el resultado y lo devuelve.
 * Si `compute` falla, el error se propaga (sin cachear errores).
 *
 * DEDUPLICACIÓN IN-FLIGHT: si dos requests simultáneos piden la misma
 * clave (p. ej. generateMetadata + RootLayout + página pidiendo settings
 * en el primer render en frío), comparten UNA sola promesa — el query
 * pesado corre una vez, no N veces en paralelo contra el pooler.
 */
const inflight = new Map<string, Promise<unknown>>();

export async function getOrSet<T>(
  ns: CacheNamespace,
  key: string,
  ttlMs: number,
  compute: () => Promise<T>
): Promise<T> {
  const hit = await cacheGet<T>(ns, key);
  if (hit !== null) return hit;

  const dedupeKey = `${ns}:${key}`;
  const existing = inflight.get(dedupeKey) as Promise<T> | undefined;
  if (existing) return existing;

  const job = (async () => {
    const fresh = await compute();
    await cacheSet(ns, key, fresh, ttlMs);
    return fresh;
  })().finally(() => {
    /* El error NO se cachea: libera la promesa para el siguiente intento. */
    inflight.delete(dedupeKey);
  });

  inflight.set(dedupeKey, job);
  return job;
}

/**
 * Invalida TODO un namespace (settings/products/search…). Con Redis
 * incrementa el contador de versión: las claves antiguas quedan
 * huérfanas y caducan por TTL — sin SCAN ni KEYS.
 */
export async function cacheInvalidateNamespace(ns: CacheNamespace): Promise<void> {
  const s = nsStats(ns);
  s.invalidations += 1;
  const next = (VERSIONS.get(ns) ?? 0) + 1;
  VERSIONS.set(ns, next);
  if (CACHE_BACKEND === "upstash") {
    try {
      await upstashCommand(["set", `fu:ver:${ns}`, String(next)]);
      // Resincroniza el resto de instancias: el TTL del version cache
      // no existe aquí — leemos el contador en cada arranque del proceso.
    } catch (error) {
      console.warn(`[cache] invalidar ${ns} (redis) falló:`, error);
    }
    return;
  }
  const prefix = `v${next - 1}:${ns}:`;
  for (const k of memory.keys()) {
    if (k.startsWith(prefix)) memory.delete(k);
  }
}

/** Borra una clave concreta (p. ej. sesión revocada expirada). */
export async function cacheDel(ns: CacheNamespace, key: string): Promise<void> {
  try {
    if (CACHE_BACKEND === "upstash") {
      const version = await upstashVersion(ns);
      await upstashCommand(["del", `fu:v${version}:${ns}:${key}`]);
    } else {
      memory.delete(memKey(ns, key, VERSIONS.get(ns) ?? 0));
    }
  } catch (error) {
    console.warn(`[cache] del ${ns}:${key} falló (fail-open):`, error);
  }
}

/** Versión actual del namespace (para singletons que no deben pasar por JSON). */
export function cacheNamespaceVersion(ns: CacheNamespace): number {
  return VERSIONS.get(ns) ?? 0;
}

/* =====================================================================
 * CONTADOR ATÓMICO (rate limiting deslizante con INCR)
 * ===================================================================== */

/**
 * Incrementa un contador con ventana `windowMs` (sliding window fija).
 * Devuelve el count actual y los ms restantes de la ventana.
 * Con Upstash es atómico entre instancias; en memoria, atómico por proceso.
 */
export async function cacheIncrWindow(
  ns: "ratelimit",
  key: string,
  windowMs: number
): Promise<{ count: number; resetMs: number }> {
  const now = Date.now();
  if (CACHE_BACKEND === "upstash") {
    try {
      const redisKey = `fu:rl:${key}:${Math.floor(now / windowMs)}`;
      const [count] = (await upstashPipeline([
        ["incr", redisKey],
        ["pexpire", redisKey, windowMs + 60_000], // margen de gracia
      ])) as number[];
      return {
        count,
        resetMs: (Math.floor(now / windowMs) + 1) * windowMs - now,
      };
    } catch (error) {
      console.warn("[cache] incrWindow (redis) falló, fallback memoria:", error);
      // fail-open a memoria
    }
  }
  const bucketKey = memKey("ratelimit", key, 0);
  const windowId = Math.floor(now / windowMs);
  const entry = memory.get(bucketKey);
  if (entry && entry.expiresAt > now) {
    const parsed = JSON.parse(entry.value) as { w: number; c: number };
    if (parsed.w === windowId) {
      parsed.c += 1;
      memory.set(bucketKey, {
        value: JSON.stringify(parsed),
        expiresAt: (windowId + 1) * windowMs,
        touched: now,
      });
      return { count: parsed.c, resetMs: (windowId + 1) * windowMs - now };
    }
  }
  memory.set(bucketKey, {
    value: JSON.stringify({ w: windowId, c: 1 }),
    expiresAt: (windowId + 1) * windowMs,
    touched: now,
  });
  return { count: 1, resetMs: (windowId + 1) * windowMs - now };
}
