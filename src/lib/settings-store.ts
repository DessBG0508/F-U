/**
 * Store key-value de site_settings — F&U Perfumes.
 *
 * Acceso a datos del CMS con CACHÉ EN MEMORIA:
 *  · getSetting(key, defaultValue) — lectura de una clave
 *  · setSetting(key, value, meta)  — escritura + invalidación de caché
 *  · getRawSettings()              — mapa completo { clave → valor }
 *  · setSettingsRaw(entries, by)   — escritura en lote (panel admin)
 *
 * Tres backends intercambiables (mismo patrón que data.ts):
 *   postgres (Supabase SQL directo) · supabase (REST) · local (Prisma/SQLite)
 *
 * Migración perezosa: si el KV está vacío y existe la fila legacy única
 * (blob JSON), se importa una sola vez a claves y se marca __meta.migrated_v2.
 */

import { isPostgresEnabled, pgQuery, pgQueryRead } from "@/lib/pg";
import { isSupabaseEnabled, supabaseAdmin } from "@/lib/supabase";
import { DATA_BACKEND } from "@/lib/data";
import { CACHE_TTL, cacheInvalidateNamespace, getOrSet } from "@/lib/cache";
import {
  SETTING_DEFS_BY_KEY,
  legacyBlobToRaw,
} from "@/lib/settings";

type RawMap = Record<string, unknown>;

const MIGRATION_KEY = "__meta.migrated_v2";

/* ---------- Caché (TTL 1 h · invalidada al escribir) ----------
 * Delegada en la capa unificada (cache.ts): memoria local o Redis
 * Upstash si hay credenciales — así N instancias comparten el mismo
 * mapa de settings y la invalidación por versión en ≤5 s.
 * Escalabilidad: hit ratio > 80% (stats en /api/health).          */

export function invalidateSettingsCache(): void {
  void cacheInvalidateNamespace("settings");
}

/** Marcador de migración perezosa (una vez por proceso). */
let migrationChecked = false;

/** Decodifica el valor almacenado (jsonb ya viene parseado; texto → JSON.parse tolerante). */
function decodeValue(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v; // texto plano sin comillas
  }
}

/* ---------- Lecturas por backend ---------- */

async function readAllRaw(): Promise<RawMap> {
  const raw: RawMap = {};

  if (DATA_BACKEND === "postgres") {
    /* Lectura pura → pgQueryRead (rutas de lectura; el pool de escritura
     * queda libre para INSERT/UPDATE reales). */
    const rows = await pgQueryRead<{ key: string; value: unknown }>(
      "select key, value from site_settings"
    );
    for (const row of rows) raw[row.key] = decodeValue(row.value);
    return raw;
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) return raw;
    const { data, error } = await sb.from("site_settings").select("key,value");
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { key: string; value: unknown }[]) {
      raw[row.key] = decodeValue(row.value);
    }
    return raw;
  }

  const { db } = await import("@/lib/db");
  const rows = await db.siteSetting.findMany();
  for (const row of rows) raw[row.key] = decodeValue(row.value);
  return raw;
}

/* ---------- Escrituras por backend ---------- */

async function upsertKey(
  key: string,
  value: unknown,
  type: string,
  group: string,
  updatedBy: string | null
): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into site_settings (key, value, type, "group", updated_by, updated_at)
       values ($1, $2::jsonb, $3, $4, $5, now())
       on conflict (key) do update
         set value = excluded.value, type = excluded.type,
             "group" = excluded."group", updated_by = excluded.updated_by,
             updated_at = now()`,
      [key, JSON.stringify(value ?? null), type, group, updatedBy]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const sb = supabaseAdmin();
    if (!sb) throw new Error("Supabase no está configurado");
    const { error } = await sb.from("site_settings").upsert(
      {
        key,
        value: value ?? null,
        type,
        group,
        updated_by: updatedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.siteSetting.upsert({
    where: { key },
    update: {
      value: JSON.stringify(value ?? null),
      type,
      group,
      updatedBy,
    },
    create: {
      key,
      value: JSON.stringify(value ?? null),
      type,
      group,
      updatedBy,
    },
  });
}

/* ---------- Migración perezosa del blob legacy ---------- */

async function readLegacyBlob(): Promise<RawMap | null> {
  try {
    if (DATA_BACKEND === "postgres") {
      const rows = await pgQueryRead<{ data: unknown }>(
        "select data from site_settings_blob where id = 1 limit 1"
      ).catch(() => []);
      if (rows[0]?.data && typeof rows[0].data === "object") return rows[0].data as RawMap;
      return null;
    }
    if (DATA_BACKEND === "supabase") {
      const sb = supabaseAdmin();
      if (!sb) return null;
      const { data } = await sb
        .from("site_settings_blob")
        .select("data")
        .eq("id", 1)
        .maybeSingle();
      return (data?.data as RawMap) ?? null;
    }
    const { db } = await import("@/lib/db");
    const row = await db.siteSettings.findUnique({ where: { id: 1 } });
    if (!row) return null;
    return JSON.parse(row.data) as RawMap;
  } catch (error) {
    console.warn("[settings-store] blob legacy ilegible:", error);
    return null;
  }
}

async function ensureMigrated(): Promise<void> {
  if (migrationChecked) return;
  migrationChecked = true;

  try {
    const raw = await readAllRaw();
    if (raw[MIGRATION_KEY] === true || raw[MIGRATION_KEY] === "true") return;
    if (Object.keys(raw).length > 0) {
      // Ya hay claves (instalación nueva sin blob) — solo marca la migración.
      await upsertKey(MIGRATION_KEY, true, "boolean", "general", null);
      return;
    }

    const blob = await readLegacyBlob();
    const imported = blob ? legacyBlobToRaw(blob) : {};
    const now = new Date().toISOString();
    console.log(
      `[settings-store] migrando site_settings legacy → KV (${Object.keys(imported).length} claves) ${now}`
    );
    for (const [key, value] of Object.entries(imported)) {
      const def = SETTING_DEFS_BY_KEY[key];
      await upsertKey(key, value, def?.type ?? "json", def?.group ?? "general", "migracion-legacy");
    }
    await upsertKey(MIGRATION_KEY, true, "boolean", "general", "migracion-legacy");
  } catch (error) {
    migrationChecked = false; // reintenta en la próxima lectura
    console.error("[settings-store] migración fallida:", error);
  }
}

/* ---------- API pública ---------- */

/**
 * Mapa completo { clave → valor } con caché de 1 hora.
 * La invalidación al escribir hace que /admin vea cambios al instante;
 * otras instancias (Redis) en ≤5 s; el TTL evita thundering herd.
 */
export async function getRawSettings(): Promise<RawMap> {
  return getOrSet<RawMap>("settings", "raw", CACHE_TTL.settings, async () => {
    await ensureMigrated();
    return readAllRaw();
  });
}

/** getSetting(key, defaultValue) — con caché; invalidada en cada escritura. */
export async function getSetting<T = unknown>(
  key: string,
  defaultValue: T
): Promise<T> {
  const raw = await getRawSettings();
  if (key in raw && raw[key] !== undefined && raw[key] !== null) {
    return raw[key] as T;
  }
  const def = SETTING_DEFS_BY_KEY[key];
  return (def?.defaultValue as T) ?? defaultValue;
}

/** setSetting(key, value) — upsert + invalidación de caché. */
export async function setSetting(
  key: string,
  value: unknown,
  meta?: { updatedBy?: string | null; type?: string; group?: string }
): Promise<void> {
  const def = SETTING_DEFS_BY_KEY[key];
  await upsertKey(
    key,
    value,
    meta?.type ?? def?.type ?? "json",
    meta?.group ?? def?.group ?? "general",
    meta?.updatedBy ?? null
  );
  invalidateSettingsCache();
}

/** Escritura en lote (guardado del panel). Devuelve las claves escritas. */
export async function setSettingsRaw(
  entries: RawMap,
  updatedBy: string | null
): Promise<string[]> {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(entries)) {
    const def = SETTING_DEFS_BY_KEY[key];
    await upsertKey(
      key,
      value,
      def?.type ?? "json",
      def?.group ?? "general",
      updatedBy
    );
    keys.push(key);
  }
  invalidateSettingsCache();
  return keys;
}

/** ¿Qué claves son editables? (para validación allowlist en la API) */
export function knownSettingKeys(): Set<string> {
  return new Set(Object.keys(SETTING_DEFS_BY_KEY));
}
