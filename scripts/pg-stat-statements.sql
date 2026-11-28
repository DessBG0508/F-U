-- AUDITORÍA B13 — pg_stat_statements en Supabase
-- Objetivo: visibilidad de consultas lentas y alertas sobre queries
-- inusuales (SELECT * sin LIMIT, scans enormes).
--
-- Ejecutar como postgres en el SQL Editor de Supabase (o psql con rol
-- admin). pg_stat_statements ya está disponible en Supabase; solo hay
-- que activarlo en shared_preload_libraries (Supabase lo trae activo
-- por defecto en proyectos nuevos).

-- 1) Verificar que la extensión está activa
select * from pg_extension where extname = 'pg_stat_statements';

-- Si no está:
-- create extension if not exists pg_stat_statements;

-- 2) Top 20 consultas más lentas (media) en el proyecto
select
  round(mean_exec_time::numeric, 1)  as media_ms,
  round(max_exec_time::numeric, 1)   as max_ms,
  calls,
  rows,
  left(query, 110)                   as query
from pg_stat_statements
where query not like '%pg_stat_statements%'
order by mean_exec_time desc
limit 20;

-- 3) Consultas con más llamadas (candidatas a cachear)
select
  calls,
  round(mean_exec_time::numeric, 1) as media_ms,
  left(query, 110)                  as query
from pg_stat_statements
order by calls desc
limit 20;

-- 4) Alerta manual: queries de lectura SIN LIMIT con alto tiempo total
select
  calls,
  round((mean_exec_time * calls)::numeric, 0) as total_ms,
  left(query, 120)                            as query
from pg_stat_statements
where query ilike 'select%' and query not ilike '% limit %'
  and mean_exec_time > 200
order by total_ms desc
limit 10;

-- Notas operativas:
--  · Reinicio de estadísticas: select pg_stat_statements_reset();
--  · La app además registra en tiempo real toda query > 1 s
--    (src/lib/pg.ts → [slow-query] + Sentry + ring buffer).
