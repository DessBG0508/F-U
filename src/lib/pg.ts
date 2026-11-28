import { readFileSync } from "fs";
import path from "path";
import { Pool, type QueryResult } from "pg";
import { captureError } from "@/lib/monitoring";

/**
 * AUDITORÍA B13 — monitoreo de consultas lentas: toda query > 2 s se
 * reporta (Sentry si está configurado + contador interno + log). El
 * diagnóstico server-side lo complementa pg_stat_statements en Supabase
 * (ver scripts/pg-stat-statements.sql).
 *
 * Umbral 2000 ms: las conexiones en frío contra el pooler de Supabase
 * (us-west-2 desde el servidor) cuestan ~1.1-1.5 s incluso para un
 * `select` trivial — eso es latencia de RED esperada, no una query lenta.
 * El warm-up (src/instrumentation.ts) elimina ese coste de la primera
 * visita; 2 s marca queries realmente problemáticas.
 * Overridable: PG_SLOW_QUERY_MS en .env.
 */
const SLOW_QUERY_MS = Number(process.env.PG_SLOW_QUERY_MS ?? 2000);

/* Un mismo label solo se loguea una vez cada 5 min: evita spam en el
 * dev-overlay cuando varios renders en frío piden lo mismo. */
const LAST_REPORTED = new Map<string, number>();
const REPORT_COOLDOWN_MS = 5 * 60_000;

async function timedQuery<T extends Record<string, unknown>>(
  label: string,
  run: () => Promise<QueryResult<T>>,
  text: string,
  params: unknown[]
): Promise<T[]> {
  const started = Date.now();
  try {
    const result = await run();
    const ms = Date.now() - started;
    if (ms > SLOW_QUERY_MS) {
      const last = LAST_REPORTED.get(label) ?? 0;
      if (Date.now() - last > REPORT_COOLDOWN_MS) {
        LAST_REPORTED.set(label, Date.now());
        const detail = `[slow-query] ${label} ${ms}ms · ${text.slice(0, 120)}`;
        console.warn(detail, { params: params.length });
        void captureError(new Error(detail), { tags: { kind: "slow-query", label } });
      }
    }
    return result.rows as T[];
  } catch (error) {
    const ms = Date.now() - started;
    if (ms > SLOW_QUERY_MS) {
      void captureError(new Error(`[slow-query-fail] ${label} ${ms}ms`), {
        tags: { kind: "slow-query", label },
      });
    }
    throw error;
  }
}

/**
 * Pool de conexiones PostgreSQL (Supabase) — solo servidor.
 *
 * Activa este backend definiendo en `.env`:
 *   SUPABASE_DB_URL=postgresql://...pooler.supabase.com:6543/postgres
 *   SUPABASE_DB_REPLICA_URL=postgresql://...pooler.supabase.com:6543/postgres  (opcional)
 *
 * (La contraseña en la URL debe ir URL-encoded: & -> %26)
 *
 * Reparto de carga (escalabilidad):
 *  · ESCRITURAS (orders, payments, subscribers, analytics_events…) → pgQuery
 *  · LECTURAS del storefront (listados, PDP, reseñas, búsquedas…)  → pgQueryRead
 *    Si hay réplica configurada se usa; si no, cae al pool primario
 *    (mismo comportamiento que hoy — cero cambios en los callers).
 *  · El pooler de Supabase (puerto 6543, pgbouncer, modo transaction)
 *    ya está activo en la URL: no abrir pools directos al 5432.
 */
let pool: Pool | null = null;
let replicaPool: Pool | null = null;

/**
 * AUDITORÍA B5 — TLS con validación completa.
 *  · rejectUnauthorized: true por defecto.
 *  · PG_SSL_CA_FILE (p.ej. ./supabase/ca-root-cert.pem) añade la CA raíz
 *    de Supabase ("Supabase Root 2021 CA", pública) al trust store del
 *    pool — el pooler presentaría una cadena "self signed" para Node
 *    porque su raíz no está en el store del sistema; con la CA explícita
 *    la validación del certificado es COMPLETA (no se desactiva nada).
 */
function buildSslConfig(): {
  rejectUnauthorized: boolean;
  ca?: string;
} {
  const rejectUnauthorized = process.env.PG_SSL_REJECT_UNAUTHORIZED !== "false";
  const caFile = process.env.PG_SSL_CA_FILE?.trim();
  if (caFile) {
    try {
      return {
        rejectUnauthorized: true,
        /* Ruta estática a la subcarpeta supabase/ (path.join con segmento
         * literal) — requisito del análisis estático de Turbopack (Next 16).
         * path.resolve(process.cwd(), caFile) — ruta totalmente dinámica —
         * disparaba "Dynamic filesystem access causes tracing of the whole
         * project" y arrastraba TODO el proyecto al bundle serverless. */
        ca: readFileSync(
          path.join(process.cwd(), "supabase", path.basename(caFile)),
          "utf8"
        ),
      };
    } catch (e) {
      console.error(
        `[pg] PG_SSL_CA_FILE ilegible (${caFile}):`,
        e instanceof Error ? e.message : e
      );
    }
  }
  return { rejectUnauthorized };
}

const POOL_BASE_CONFIG = {
  /* AUDITORÍA B5: TLS con validación de certificado activada por defecto
   * (rejectUnauthorized: true). Con PG_SSL_CA_FILE se valida contra la
   * CA raíz pública de Supabase; solo si un entorno privado necesita
   * desactivarla se define PG_SSL_REJECT_UNAUTHORIZED=false explícito. */
  ssl: buildSslConfig(),
  // Supabase pooler (puerto 6543, pgbouncer) ya activo — max bajo por conexión
  max: Number(process.env.PG_POOL_MAX ?? 5),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15000,
};

export function getPgPool(): Pool {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) throw new Error("SUPABASE_DB_URL no está definido en .env");
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      ...POOL_BASE_CONFIG,
    });
  }
  return pool;
}

/** Pool de la réplica de lectura (opcional). Solo servidor. */
function getReplicaPool(): Pool | null {
  const url = process.env.SUPABASE_DB_REPLICA_URL?.trim();
  if (!url) return null;
  if (!replicaPool) {
    replicaPool = new Pool({
      connectionString: url,
      ...POOL_BASE_CONFIG,
    });
  }
  return replicaPool;
}

export function isPostgresEnabled(): boolean {
  return Boolean(process.env.SUPABASE_DB_URL?.trim());
}

/** Ejecuta un query parametrizado y devuelve las filas tipadas. */
export async function pgQuery<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  return timedQuery("write", () => getPgPool().query(text, params), text, params);
}

/**
 * Lectura parametrizada para el storefront (queries read-heavy).
 * Enruta a la réplica si SUPABASE_DB_REPLICA_URL está definida;
 * si no, usa el pool primario (fallback transparente).
 * Las escrituras deben seguir usando pgQuery (consistencia inmediata).
 */
export async function pgQueryRead<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const replica = getReplicaPool();
  const target = replica ?? getPgPool();
  return timedQuery(
    replica ? "read-replica" : "read",
    () => target.query(text, params),
    text,
    params
  );
}
