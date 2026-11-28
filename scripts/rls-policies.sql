-- ============================================================================
-- AUDITORÍA B4 — Row Level Security (RLS) para Supabase
-- ============================================================================
-- Estado: PENDIENTE DE EJECUTAR en el proyecto Supabase de producción
-- (el panel de este entorno no tiene credenciales service_role; el
-- backend activo es el pool Postgres directo, que NO pasa por PostgREST).
--
-- Este script endurece la vía PostgREST (anon/authenticated) por si algún
-- día se expone la anon key o se crean vistas públicas: SIN RLS, quien
-- tenga la anon key leería TODO el schema vía REST.
--
-- Cómo ejecutarlo: Supabase Dashboard → SQL Editor → pegar y Run,
-- o psql "$SUPABASE_DB_URL" -f scripts/rls-policies.sql
-- ============================================================================

-- 0) Diagnóstico previo: ¿qué tablas ya tienen RLS?
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- ============================================================================
-- 1) Activar RLS en TODAS las tablas de aplicación
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'users','orders','payments','password_reset_tokens','subscribers',
    'analytics_events','email_messages','email_events','audit_logs',
    'revoked_tokens','consents','privacy_requests','products',
    'product_variants','product_notes','product_images','banners',
    'site_settings','roles','role_permissions','user_roles','carts'
  ]
  loop
    execute format('alter table if exists public.%I enable row level security;', t);
  end loop;
end $$;

-- ============================================================================
-- 2) Política por defecto: DENY ALL a anon/authenticated.
--    El backend usa la service_role (bypassa RLS) o el pool directo, así
--    que la aplicación sigue funcionando intacta. Solo se abre lo que
--    realmente necesite un cliente REST en el futuro.
-- ============================================================================

-- Sin políticas creadas = acceso denegado para anon/authenticated.
-- (RLS activo + cero policies = deny-by-default, el objetivo.)

-- ============================================================================
-- 3) (Opcional) Si algún día se expone la anon key, abrir SOLO lectura
--    pública del catálogo activo y eliminar este comentario:
--
-- create policy "catalogo_lectura_publica"
--   on public.products for select
--   to anon, authenticated
--   using (coalesce(active, true) = true);
-- ============================================================================

-- 4) Verificación post-ejecución (debe devolver rowsecurity = true en todo)
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- 5) Prueba de penetración sugerida (con anon key vía PostgREST):
--    curl "$SUPABASE_URL/rest/v1/orders?select=*" -H "apikey: $ANON_KEY"
--    → esperado: [] o 401/403 (NUNCA las órdenes reales).
-- ============================================================================
