-- ============================================================================
-- F&U PERFUMES · Esquema para Supabase (PostgreSQL)
-- ============================================================================
-- Cómo usarlo:
--   1. Entra a tu proyecto en supabase.com → SQL Editor → New query
--   2. Pega TODO este archivo y ejecuta "Run"
--   3. Copia SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY a tu .env
--   4. (Opcional) Migra el catálogo actual: bun run scripts/migrate-to-supabase.ts
--
-- Todas las tablas tienen RLS habilitado y SIN políticas públicas:
-- el acceso se realiza únicamente desde el servidor con la
-- SUPABASE_SERVICE_ROLE_KEY (que omite RLS). El público nunca accede
-- directamente a estas tablas.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- PRODUCTS --
create table if not exists public.products (
  id            text primary key default gen_random_uuid()::text,
  slug          text not null unique,
  name          text not null,
  subtitle      text not null,
  category      text not null check (category in ('MUJER','HOMBRE','UNISEX','KIT')),
  family        text not null,
  type          text not null check (type in ('PERFUME','ELIXIR','MIST','KIT')),
  description   text not null,
  notes_top     text not null,
  notes_heart   text not null,
  notes_base    text not null,
  duration      text not null,
  projection    text not null,
  sizes         jsonb not null default '[]'::jsonb,
  price         integer not null,
  compare_price integer,
  is_new        boolean not null default false,
  featured      boolean not null default false,
  active        boolean not null default true,
  rating        numeric(3,2) not null default 4.5,
  reviews       integer not null default 32,
  image         text not null,
  created_at    timestamptz not null default now()
);

-- ------------------------------------------------------------------- USERS --
create table if not exists public.users (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  email         text not null unique,
  phone         text,
  password_hash text not null,
  role          text not null default 'CLIENTE' check (role in ('CLIENTE','ADMIN')),
  totp_secret   text,
  totp_enabled  boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Migración para proyectos creados antes de la auditoría de seguridad
alter table public.users add column if not exists totp_secret  text;
alter table public.users add column if not exists totp_enabled boolean not null default false;

-- --------------------------------------------------------------- AUDIT LOG --
-- Bitácora de seguridad: todas las acciones de administración y eventos
-- de autenticación relevantes. Consultable desde /cuenta → Auditoría.
create table if not exists public.audit_logs (
  id         text primary key default gen_random_uuid()::text,
  user_id    text,
  user_email text,
  action     text not null,
  resource   text,
  details    jsonb,
  ip         text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_action_idx     on public.audit_logs(action);
create index if not exists audit_logs_user_email_idx on public.audit_logs(user_email);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);

-- ----------------------------------------------------------- REVOKED TOKENS --
-- Sesiones revocadas al cerrar sesión, hasta su expiración natural.
create table if not exists public.revoked_tokens (
  sid        text primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists revoked_tokens_expires_at_idx on public.revoked_tokens(expires_at);

-- ------------------------------------------------------------------ ORDERS --
create table if not exists public.orders (
  id         text primary key default gen_random_uuid()::text,
  reference  text not null unique,
  customer   text not null,
  phone      text not null,
  email      text,
  items      jsonb not null default '[]'::jsonb,
  total      integer not null,
  status     text not null default 'POR_ENCARGO'
             check (status in (
               'POR_ENCARGO',
               'pendiente_pago','comprobante_subido','pago_rechazado',
               'pago_confirmado','en_produccion',
               'EN_TALLER','LISTO','ENTREGADO'
             )),
  payment_method    text not null default 'POR_CONFIRMAR',
  payment_confirmed boolean not null default false,
  user_id    text references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists orders_user_id_idx on public.orders(user_id);
create index if not exists orders_created_at_idx on public.orders(created_at desc);

-- ---------------------------------------------------- PAYMENT METHODS / PAYMENTS --
-- Sistema de pagos híbrido: transferencia con validación manual por admin.
-- La tarjeta futura NUNCA almacena datos aquí (tokenización externa del PSP).
create table if not exists public.payment_methods (
  id             text primary key default gen_random_uuid()::text,
  bank_name      text not null,
  account_holder text not null,
  account_number text not null default '',
  clabe          text not null default '',
  swift          text not null default '',
  instructions   text not null default '',
  is_active      boolean not null default true,
  display_order  integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.payments (
  id               text primary key default gen_random_uuid()::text,
  order_id         text not null references public.orders(id) on delete cascade,
  method_id        text references public.payment_methods(id) on delete set null,
  amount           integer not null,
  currency         text not null default 'MXN',
  reference        text not null unique, -- FU-XXXXXX · concepto de la transferencia
  attempt          integer not null default 1,
  status           text not null default 'pendiente'
                   check (status in ('pendiente','validado','rechazado')),
  comprobante_url  text, -- data URL imagen/PDF ≤5MB · se sirve bajo demanda
  comprobante_name text,
  comprobante_type text,
  expires_at       timestamptz not null default now() + interval '72 hours',
  validated_by     text,
  validated_at     timestamptz,
  rejection_reason text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists payments_order_id_idx   on public.payments(order_id);
create index if not exists payments_status_idx     on public.payments(status);
create index if not exists payments_validated_by_idx on public.payments(validated_by);

-- ---------------------------------------------------------------- RLS EXTRA --
alter table public.payment_methods enable row level security;
alter table public.payments        enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe;
-- los clientes acceden exclusivamente vía /api/* con sus propias reglas.

-- ------------------------------------------------- CATÁLOGO SEPHORA-GRADE --
-- Modelo normalizado: árbol de categorías, productos con SKU, variantes
-- con stock por tamaño, galería de imágenes, pirámide olfativa, reseñas
-- con compra verificada y colecciones editoriales.
create table if not exists public.categories (
  id          text primary key default gen_random_uuid()::text,
  slug        text not null unique,
  name        text not null,
  theme_color text not null default '#b89968',
  parent_id   text references public.categories(id) on delete cascade,
  sort_order  integer not null default 0,
  is_virtual  boolean not null default false
);

create table if not exists public.catalog_products (
  id          text primary key default gen_random_uuid()::text,
  sku         text not null unique,
  slug        text not null unique,
  name        text not null,
  subtitle    text not null default '',
  brand       text not null default 'F&U Perfumes',
  description text not null default '',
  category_id text not null references public.categories(id),
  family      text not null,
  format      text not null default 'PERFUME',
  duration    text not null default '8-10 horas',
  projection  text not null default 'Moderada-Alta',
  is_active   boolean not null default true,
  is_featured boolean not null default false,
  is_new      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.product_variants (
  id         text primary key default gen_random_uuid()::text,
  product_id text not null references public.catalog_products(id) on delete cascade,
  size_ml    integer not null,
  price      integer not null,
  old_price  integer,
  stock      integer not null default 0,
  sku        text not null unique,
  barcode    text,
  is_default boolean not null default false,
  unique (product_id, size_ml)
);

create table if not exists public.product_images (
  id         text primary key default gen_random_uuid()::text,
  product_id text not null references public.catalog_products(id) on delete cascade,
  url        text not null,
  alt        text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false
);

create table if not exists public.product_notes (
  id         text primary key default gen_random_uuid()::text,
  product_id text not null references public.catalog_products(id) on delete cascade,
  note_type  text not null check (note_type in ('salida','corazon','fondo')),
  ingredient text not null,
  sort_order integer not null default 0
);
create index if not exists product_notes_product_idx on public.product_notes(product_id);

create table if not exists public.product_reviews (
  id            text primary key default gen_random_uuid()::text,
  product_id    text not null references public.catalog_products(id) on delete cascade,
  user_id       text references public.users(id) on delete set null,
  author_name   text not null,
  rating        integer not null check (rating between 1 and 5),
  title         text not null default '',
  body          text not null,
  is_verified   boolean not null default false,
  helpful_count integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists product_reviews_product_idx on public.product_reviews(product_id);

create table if not exists public.collections (
  id          text primary key default gen_random_uuid()::text,
  slug        text not null unique,
  name        text not null,
  description text not null default '',
  banner_url  text not null default ''
);

create table if not exists public.collection_products (
  collection_id text not null references public.collections(id) on delete cascade,
  product_id    text not null references public.catalog_products(id) on delete cascade,
  primary key (collection_id, product_id)
);

alter table public.categories         enable row level security;
alter table public.catalog_products   enable row level security;
alter table public.product_variants   enable row level security;
alter table public.product_images     enable row level security;
alter table public.product_notes      enable row level security;
alter table public.product_reviews    enable row level security;
alter table public.collections        enable row level security;
alter table public.collection_products enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe.

-- -------------------------------------------------------------- SUBSCRIBERS --
create table if not exists public.subscribers (
  id         text primary key default gen_random_uuid()::text,
  name       text not null,
  email      text not null unique,
  source     text not null default 'footer',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------- SITE SETTINGS --
-- CMS key-value (PANEL ADMIN sin tocar código):
--   key   → clave única (ej: "social.instagram")
--   value → JSON (string | json | image | rich_text | boolean…)
--   type  → string|url|email|phone|image|rich_text|boolean|json
--   group → general|social|contact|payment|hero|homepage|newsletter|seo|legal
-- El blob legacy (una fila JSON) se renombra a site_settings_blob y se
-- importa a claves la primera vez que el backend lee la configuración.
create table if not exists public.site_settings_blob (
  id         integer primary key default 1,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

do $$
begin
  -- Migración idempotente: si site_settings tiene la forma antigua (columna
  -- data), renómbrala a site_settings_blob para dejar sitio al KV nuevo.
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'site_settings'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'site_settings' and column_name = 'data'
  ) and not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'site_settings_blob'
  ) then
    alter table public.site_settings rename to site_settings_blob;
  end if;
end $$;

create table if not exists public.site_settings (
  key        text primary key,
  value      jsonb not null default 'null'::jsonb,
  type       text  not null default 'string',
  "group"    text  not null default 'general',
  updated_by text,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ BANNERS --
-- Banners programados: la activación por ventana de fechas se evalúa AL LEER
-- (is_active AND start_date ≤ now() AND (end_date IS NULL OR end_date ≥ now())),
-- así un banner de Black Friday se publica solo, sin cron ni redeploy.
create table if not exists public.banners (
  id         uuid primary key default gen_random_uuid(),
  position   text not null default 'medium' check (position in ('hero','medium','side')),
  image_url  text not null,
  link_url   text not null default '',
  alt        text not null default '',
  start_date timestamptz,
  end_date   timestamptz,
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists banners_position_idx on public.banners (position, sort_order);

-- -------------------------------------------------------------------- RLS --
alter table public.products      enable row level security;
alter table public.users         enable row level security;
alter table public.orders        enable row level security;
alter table public.subscribers   enable row level security;
alter table public.site_settings enable row level security;
alter table public.site_settings_blob enable row level security;
alter table public.banners       enable row level security;
alter table public.audit_logs    enable row level security;
alter table public.revoked_tokens enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe.

-- ============================================================================
-- CUENTA DE ADMINISTRADOR  (panel visible en /cuenta al iniciar sesión)
-- Correo: admin@fuperfumes.com
-- Contraseña: NUNCA en este archivo (estuvo expuesta). Se gestiona con
--   ADMIN_PASSWORD en .env + `bun run scripts/create-admin.ts`,
--   y se rota desde /cuenta → Seguridad tras el primer login.
-- Sustituye :ADMIN_HASH por el hash impreso por scripts/create-admin.ts.
-- ============================================================================
insert into public.users (name, email, role, password_hash)
values (
  'Dirección F&U',
  'admin@fuperfumes.com',
  'ADMIN',
  ':ADMIN_HASH'
)
on conflict (email) do update
  set role = 'ADMIN',
      password_hash = excluded.password_hash;
-- ============================================================================
-- RBAC GRANULAR — roles, role_permissions, user_roles
-- ============================================================================
-- Recursos: products · orders · users · subscribers · settings · audit_logs
-- Acciones: read · create · update · delete · export
--
-- La app de servidor (service role / pooler postgres) omite RLS; las
-- políticas siguientes alinean la BASE DE DATOS con los roles por si en el
-- futuro se conecta directamente con tokens de usuario (auth.jwt()).
-- ============================================================================

create table if not exists public.roles (
  id          text primary key, -- superadmin | admin | editor | finance | support | customer
  name        text not null,
  description text not null default '',
  position    integer not null default 0
);

create table if not exists public.role_permissions (
  role_id  text not null references public.roles(id) on delete cascade,
  resource text not null,
  actions  text not null default 'read', -- CSV: "read,create,update,delete,export"
  primary key (role_id, resource)
);

create table if not exists public.user_roles (
  id          text primary key default gen_random_uuid()::text,
  user_id     text not null references public.users(id) on delete cascade,
  role_id     text not null references public.roles(id) on delete cascade,
  assigned_by text,
  assigned_at timestamptz not null default now(),
  unique (user_id, role_id)
);

create index if not exists user_roles_user_id_idx on public.user_roles(user_id);

-- users.role admite ahora los roles del equipo (antes solo CLIENTE/ADMIN)
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check
  check (role in ('CLIENTE','ADMIN','SUPERADMIN','EDITOR','FINANCE','SUPPORT'));

-- ---------------------------------------------------------------- SEED ROLES --
insert into public.roles (id, name, description, position) values
  ('superadmin','Superadministrador','Acceso total + gestión de usuarios y roles',1),
  ('admin','Administrador','Catálogo, pedidos, clientes y configuración',2),
  ('editor','Editor de catálogo','Solo catálogo (CRUD productos, sin precios ni pedidos)',3),
  ('finance','Finanzas','Pedidos y reportes financieros',4),
  ('support','Soporte / Ventas','Lectura de pedidos + gestión de clientes',5),
  ('customer','Cliente','Cuenta estándar de comprador',6)
on conflict (id) do nothing;

insert into public.role_permissions (role_id, resource, actions) values
  -- superadmin: todo
  ('superadmin','products','read,create,update,delete,export'),
  ('superadmin','orders','read,create,update,delete,export'),
  ('superadmin','users','read,create,update,delete,export'),
  ('superadmin','subscribers','read,create,update,delete,export'),
  ('superadmin','settings','read,create,update,delete,export'),
  ('superadmin','audit_logs','read,create,update,delete,export'),
  -- admin
  ('admin','products','read,create,update,delete'),
  ('admin','orders','read,update'),
  ('admin','users','read,create,update'),
  ('admin','subscribers','read,delete'),
  ('admin','settings','read,update'),
  ('admin','audit_logs','read'),
  -- editor: solo catálogo, sin precios (la API le descarta price/sizes.price)
  ('editor','products','read,create,update,delete'),
  -- finance: pedidos + reportes financieros
  ('finance','orders','read,update,export'),
  -- support: lectura de pedidos + gestión de clientes
  ('support','orders','read'),
  ('support','users','read,create,update'),
  ('support','subscribers','read')
on conflict (role_id, resource) do nothing;

-- Superadmin inicial (criterio de aceptación: admin@fuperfumes.com → superadmin)
insert into public.user_roles (user_id, role_id, assigned_by)
select u.id, 'superadmin', 'seed'
from public.users u
where u.email = 'admin@fuperfumes.com'
  and not exists (select 1 from public.user_roles ur where ur.user_id = u.id)
on conflict (user_id, role_id) do nothing;

-- --------------------------------------------------------------------- RLS --
alter table public.roles            enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles       enable row level security;

-- Rol efectivo desde el JWT (alineación app ↔ base de datos).
-- Supabase emite el claim "role"; los tokens propios pueden incluir el rol
-- RBAC en app_metadata → auth.jwt() ->> 'role'.
create or replace function public.fu_current_rbac_role()
returns text language sql stable as $$
  select coalesce(auth.jwt() ->> 'rbac_role', 'customer');
$$;

-- roles / role_permissions: el personal lee; solo superadmin escribe.
drop policy if exists roles_staff_read on public.roles;
create policy roles_staff_read on public.roles
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','editor','finance','support'));

drop policy if exists roles_superadmin_write on public.roles;
create policy roles_superadmin_write on public.roles
  for all to authenticated
  using (public.fu_current_rbac_role() = 'superadmin')
  with check (public.fu_current_rbac_role() = 'superadmin');

drop policy if exists role_permissions_staff_read on public.role_permissions;
create policy role_permissions_staff_read on public.role_permissions
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','editor','finance','support'));

drop policy if exists role_permissions_superadmin_write on public.role_permissions;
create policy role_permissions_superadmin_write on public.role_permissions
  for all to authenticated
  using (public.fu_current_rbac_role() = 'superadmin')
  with check (public.fu_current_rbac_role() = 'superadmin');

-- user_roles: lectura del personal, escritura solo superadmin.
drop policy if exists user_roles_staff_read on public.user_roles;
create policy user_roles_staff_read on public.user_roles
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','finance','support')
         or user_id = auth.uid()::text);

drop policy if exists user_roles_superadmin_write on public.user_roles;
create policy user_roles_superadmin_write on public.user_roles
  for all to authenticated
  using (public.fu_current_rbac_role() = 'superadmin')
  with check (public.fu_current_rbac_role() = 'superadmin');

-- products: catálogo visible para el personal; mutación admin/editor/superadmin.
drop policy if exists products_staff_read on public.products;
create policy products_staff_read on public.products
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','editor','finance','support'));

drop policy if exists products_catalog_write on public.products;
create policy products_catalog_write on public.products
  for all to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','editor'))
  with check (public.fu_current_rbac_role() in ('superadmin','admin','editor'));

-- orders: lectura admin/finance/support/superadmin; mutación admin/finance/superadmin.
drop policy if exists orders_staff_read on public.orders;
create policy orders_staff_read on public.orders
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','finance','support')
         or user_id = auth.uid()::text);

drop policy if exists orders_ops_write on public.orders;
create policy orders_ops_write on public.orders
  for all to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','finance'))
  with check (public.fu_current_rbac_role() in ('superadmin','admin','finance'));

-- users: gestión de clientes (support/admin/superadmin); superadmin total.
drop policy if exists users_staff_read on public.users;
create policy users_staff_read on public.users
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','finance','support')
         or id = auth.uid()::text);

drop policy if exists users_staff_write on public.users;
create policy users_staff_write on public.users
  for all to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','support'))
  with check (public.fu_current_rbac_role() in ('superadmin','admin','support'));

-- subscribers: lectura admin/support/superadmin; borrado admin/superadmin.
drop policy if exists subscribers_staff_read on public.subscribers;
create policy subscribers_staff_read on public.subscribers
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','support'));

drop policy if exists subscribers_admin_write on public.subscribers;
create policy subscribers_admin_write on public.subscribers
  for all to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin'))
  with check (public.fu_current_rbac_role() in ('superadmin','admin'));

-- settings: lectura del personal; escritura admin/superadmin.
drop policy if exists settings_staff_read on public.site_settings;
create policy settings_staff_read on public.site_settings
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin','editor','finance','support'));

drop policy if exists settings_admin_write on public.site_settings;
create policy settings_admin_write on public.site_settings
  for all to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin'))
  with check (public.fu_current_rbac_role() in ('superadmin','admin'));

-- audit_logs: solo superadmin/admin consultan; nadie escribe por RLS
-- (la app de servidor la alimenta con service role).
drop policy if exists audit_logs_read on public.audit_logs;
create policy audit_logs_read on public.audit_logs
  for select to authenticated
  using (public.fu_current_rbac_role() in ('superadmin','admin'));

-- ============================================================================
-- PRIVACIDAD · LFPDPPP/GDPR — consents (inmutable), privacy_requests,
-- doble opt-in de newsletter, bloqueo y anonimización de cuentas
-- ============================================================================

-- Solicitudes ARCO: Acceso · Rectificación · Cancelación · Oposición (72 h)
create table if not exists public.privacy_requests (
  id          text primary key default gen_random_uuid()::text,
  user_id     text,
  user_email  text,
  type        text not null check (type in ('ACCESS','RECTIFY','CANCEL','OPPOSE')),
  status      text not null default 'RESOLVED' check (status in ('PENDING','RESOLVED','REJECTED')),
  details     jsonb,
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists privacy_requests_status_idx on public.privacy_requests(status);
create index if not exists privacy_requests_created_at_idx on public.privacy_requests(created_at desc);

-- Consentimientos: registro INMUTABLE (append-only) con trazabilidad
create table if not exists public.consents (
  id         text primary key default gen_random_uuid()::text,
  user_id    text,
  subject    text,
  purpose    text not null check (purpose in ('essential','analytics','marketing','newsletter')),
  granted    boolean not null,
  ip         text,
  user_agent text,
  version    text not null default '1.0',
  created_at timestamptz not null default now()
);
create index if not exists consents_user_id_idx  on public.consents(user_id);
create index if not exists consents_subject_idx  on public.consents(subject);
create index if not exists consents_purpose_idx  on public.consents(purpose);

-- Bloqueo, baja ARCO (soft delete) y derecho al olvido en users
alter table public.users add column if not exists blocked_at    timestamptz;
alter table public.users add column if not exists blocked_reason text;
alter table public.users add column if not exists cancelled_at  timestamptz;
alter table public.users add column if not exists anonymized_at timestamptz;

-- Doble opt-in del boletín en subscribers
alter table public.subscribers add column if not exists status        text not null default 'CONFIRMED';
alter table public.subscribers add column if not exists confirm_token text;
alter table public.subscribers add column if not exists confirmed_at  timestamptz;
create unique index if not exists subscribers_confirm_token_idx on public.subscribers(confirm_token);
-- Suscriptores previos al doble opt-in: consentimiento implícito
update public.subscribers set status = 'CONFIRMED',
  confirmed_at = coalesce(confirmed_at, created_at)
where status is null or status = '' or confirmed_at is null;

-- -------------------------------------------------------------------- RLS --
alter table public.privacy_requests enable row level security;
alter table public.consents         enable row level security;
-- El titular puede leer SUS solicitudes y SUS consentimientos vía JWT;
-- la escritura es exclusiva del servidor (service role).
drop policy if exists privacy_requests_owner_read on public.privacy_requests;
create policy privacy_requests_owner_read on public.privacy_requests
  for select to authenticated
  using (user_id = auth.uid()::text or user_email = auth.jwt() ->> 'email'
         or public.fu_current_rbac_role() in ('superadmin','admin'));

drop policy if exists consents_owner_read on public.consents;
create policy consents_owner_read on public.consents
  for select to authenticated
  using (user_id = auth.uid()::text or subject = auth.jwt() ->> 'email');

-- ============================================================================
-- ==== ANALYTICS ESCALABILIDAD: ÍNDICES + EVENTOS ====
-- ============================================================================
-- Índices compuestos para los listados del storefront y el panel admin.
-- Todo idempotente: se puede re-ejecutar sin efectos secundarios.

-- catalog_products: listados por categoría / familia y feed de activos
create index if not exists idx_catalog_products_category_active on public.catalog_products(category_id, is_active);
create index if not exists idx_catalog_products_active          on public.catalog_products(is_active);
create index if not exists idx_catalog_products_family_active   on public.catalog_products(family, is_active);

-- product_variants / product_images / collection_products: lookup por producto
create index if not exists idx_product_variants_product    on public.product_variants(product_id);
create index if not exists idx_product_images_product      on public.product_images(product_id);
create index if not exists idx_collection_products_product on public.collection_products(product_id);

-- orders: panel admin (pedidos de un usuario por estado) + feed cronológico
-- (orders_created_at_idx ya existe arriba; se re-declara por idempotencia)
create index if not exists idx_orders_user_status_created on public.orders(user_id, status, created_at desc);
create index if not exists orders_created_at_idx          on public.orders(created_at desc);

-- product_reviews: reseñas recientes por producto (PDP) + badge "compra verificada"
create index if not exists idx_product_reviews_product_created on public.product_reviews(product_id, created_at desc);
create index if not exists idx_product_reviews_verified        on public.product_reviews(is_verified);

-- subscribers: filtro por estado (PENDING | CONFIRMED | RE_PERMISSION)
create index if not exists idx_subscribers_status on public.subscribers(status);

-- ------------------------------------------------------------ ANALYTICS EVENTS --
-- Eventos custom (add_to_cart, checkout_start, checkout_complete,
-- newsletter_signup, search, product_view…). Se almacenan localmente y se
-- reenvían a GA4/Mixpanel si hay creds. props es JSON libre; session_id es
-- el id anónimo por visitante (cookie fu_sid_anon).
create table if not exists public.analytics_events (
  id         text primary key default gen_random_uuid()::text,
  name       text not null,
  props      jsonb not null default '{}'::jsonb,
  session_id text not null default '',
  user_id    text,
  path       text not null default '',
  referrer   text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists analytics_events_name_idx       on public.analytics_events(name);
create index if not exists analytics_events_created_at_idx on public.analytics_events(created_at desc);
create index if not exists analytics_events_session_idx    on public.analytics_events(session_id);
alter table public.analytics_events enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe;
-- los eventos se insertan vía /api/* (con rate limit) nunca desde el cliente.

-- ============================================================================
-- ==== EMAIL INFRAESTRUCTURA: COLA + TRACKING ====
-- ============================================================================
-- Cola durable de email (pending|sent|failed|cancelled) con reintentos
-- exponenciales (next_attempt_at) y snapshot HTML para vista previa /
-- reenvío desde /admin/emails; eventos de tracking (open · click ·
-- unsubscribe); tokens de reset de contraseña (hash, 30 min, un solo uso)
-- y snapshots de carrito para el email de carrito abandonado.
-- La cola vive en src/lib/mail-queue.ts; el store dual-backend en
-- src/lib/emails-store.ts. Proveedores: Resend (transaccional) y
-- Brevo (marketing) vía REST — fallback dev sin credenciales.

-- Verificación de email tras el registro (plantilla welcome)
alter table public.users add column if not exists email_verified_at timestamptz;

-- email_messages: cola durable + snapshot del email renderizado
create table if not exists public.email_messages (
  id              text primary key default gen_random_uuid()::text,
  to_email        text not null,
  subject         text not null,
  template        text not null, -- welcome | order_received | abandoned_cart | …
  category        text not null default 'transaccional', -- transaccional | marketing
  status          text not null default 'pending', -- pending | sent | failed | cancelled
  provider        text not null default 'dev', -- resend | brevo | dev
  provider_id     text,
  error           text,
  attempts        integer not null default 0,
  max_attempts    integer not null default 5,
  next_attempt_at timestamptz not null default now(), -- reintento exponencial
  payload         jsonb not null default '{}'::jsonb, -- variables de la plantilla
  html            text not null default '', -- snapshot (preview admin + reenvío)
  text_body       text not null default '',
  opens           integer not null default 0,
  clicks          integer not null default 0,
  last_open_at    timestamptz,
  last_click_at   timestamptz,
  user_id         text,
  order_id        text, -- referencia FU-XXXXXX
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_email_messages_status_next on public.email_messages(status, next_attempt_at);
create index if not exists idx_email_messages_template    on public.email_messages(template);
create index if not exists idx_email_messages_to          on public.email_messages(to_email);
create index if not exists idx_email_messages_created     on public.email_messages(created_at desc);
create index if not exists idx_email_messages_order       on public.email_messages(order_id);

-- email_events: opens, clicks y bajas (unsubscribe) por mensaje
create table if not exists public.email_events (
  id         text primary key default gen_random_uuid()::text,
  message_id text not null references public.email_messages(id) on delete cascade,
  type       text not null, -- open | click | unsubscribe
  url        text,
  user_agent text not null default '',
  ip         text,
  created_at timestamptz not null default now()
);
create index if not exists idx_email_events_message on public.email_events(message_id);
create index if not exists idx_email_events_type    on public.email_events(type, created_at desc);

-- password_reset_tokens: hash del token — el token plano NUNCA se guarda
create table if not exists public.password_reset_tokens (
  id         text primary key default gen_random_uuid()::text,
  token_hash text not null unique, -- sha256 hex
  user_id    text not null,
  expires_at timestamptz not null, -- 30 minutos
  used_at    timestamptz, -- un solo uso
  created_at timestamptz not null default now()
);
create index if not exists idx_password_reset_tokens_user on public.password_reset_tokens(user_id, expires_at);

-- cart_pings: snapshot del carrito para el email de carrito abandonado
-- (sid = sessionId anónimo fu_anon_sid o "user:<uid>"; sin email no se envía)
create table if not exists public.cart_pings (
  sid           text primary key,
  email         text,
  user_name     text,
  items_count   integer not null default 0,
  total         integer not null default 0,
  converted_at  timestamptz, -- checkout completado → no enviar abandoned_cart
  last_email_at timestamptz, -- dedup: máx 1 email abandonado por 24 h
  updated_at    timestamptz not null default now()
);

-- -------------------------------------------------------------------- RLS --
alter table public.email_messages        enable row level security;
alter table public.email_events          enable row level security;
alter table public.password_reset_tokens enable row level security;
alter table public.cart_pings            enable row level security;
-- Sin políticas públicas: solo el servidor (service role) lee y escribe;
-- la cola se procesa vía /api/cron/* y el tracking vía /api/mail/*,
-- nunca desde el cliente.

-- Items del carrito abandonado (JSON con nombre/talla/qty/precio)
alter table public.cart_pings add column if not exists items jsonb not null default '[]'::jsonb;
