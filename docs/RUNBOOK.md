# RUNBOOK — F&U Perfumes · Operación de emergencia

> Guía de 1 página para responder incidentes en producción.
> Revisar tras cada turn-over de personal. Última actualización: MMXXVI.

## Contactos de emergencia (completar antes del go-live)

| Rol | Nombre | Contacto | Horario |
|---|---|---|---|
| Propietario / decisión final | — | `TODO: teléfono` | 24 h |
| Técnico responsable (hot-fix 24 h) | — | `TODO: teléfono + email` | 24 h |
| Hosting / infraestructura | Vercel (vercel.com/support) o servidor propio | dashboard | 24 h |
| Base de datos | Supabase (support@supabase.io) | dashboard → Help | 24 h |
| Dominio / DNS | Registrador del dominio fuperfumes.com | panel | — |
| Pagos (transferencias) | Banco del taller + responsable de conciliación | `TODO` | horario bancario |
| Abuso / seguridad | `security@fuperfumes.com` (crearlo antes del go-live) | email | 24 h |

## Accesos de último recurso

- **Vercel/Panel**: account `TODO` — 2FA activa en la cuenta del panel.
- **Supabase**: project `TODO` — credenciales en el gestor de contraseñas del
  equipo (NUNCA en chat, email o este documento).
- **Admin tienda**: `/admin` — cuenta `admin@fuperfumes.com` (contraseña
  rotada en go-live — ver SECURITY.md §Secretos).
- **Secretos en producción**: `TODO: referencia al gestor de contraseñas`
  (1Password / Bitwarden). Rotación ante incidente: ver abajo.

## Incidentes frecuentes — qué hacer

### 1. Tienda caída / 5xx masivo
1. Verificar `/api/health` y el uptime monitor (BetterStack/UptimeRobot).
2. Vercel → Deployments → **Rollback instantáneo** al último deploy verde
   (botón "Promote to Production" del build anterior). *Plan de rollback:
   siempre conservar 2 deploys verdes; nunca sobrescribir el último bueno.*
3. Si el origen es la DB → ver incidente 3.
4. Comunicar en redes si el outage > 15 min.

### 2. Bug visual / funcional sin caída
1. Reproducir en preview deployment (Vercel genera preview por branch).
2. Fix → PR → preview OK → promote. Rollback si el fix tarda > 2 h.
3. Registrar en audit_logs / GitHub issue para post-mortem semanal.

### 3. Base de datos corrupta o borrado accidental
1. **Congelar escrituras**: pausar el cron de retención, desactivar
   `POST /api/orders` temporalmente (feature flag o deploy de rollback).
2. Supabase → Database → Backups: restaurar el snapshot diario más
   reciente en un proyecto paralelo, comparar, luego promover.
3. Si solo afecta pedidos: reconstruir desde los CSV diarios
   (`scripts/export-csv.ts` → `db/exports/`) + emails transaccionales.
4. Escalar a Supabase Support si el RPO supera 24 h.

### 4. Compromiso de credenciales (admin filtrada, secret filtrado)
1. **Rotar de inmediato**: contraseña admin (Mi cuenta → Seguridad),
   `AUTH_SECRET`, `SUPABASE_DB_URL`, claves de Resend y GA4.
2. Cerrar sesiones: cambiar `AUTH_SECRET` invalida todas las cookies de
   sesión firmadas.
3. Revisar `audit_logs` (panel → Auditoría) buscando logins anómalos.
4. Documentar qué pudo filtrarse y notificar a afectados si hay PII
   (obligación LFPDPPP ante brechas significativas).

### 5. Pago por transferencia no conciliado
1. Panel → Pagos: buscar referencia FU-XXXXXX, revisar comprobante subido.
2. Validar/rechazar con motivo — el cliente recibe email automático.
3. Conciliar contra el estado bancario; discrepancias → contacto bancario.

### 6. Pico de tráfico (campaña / prensa)
1. El stack es stateless + cacheado (ISR 30 s, cache tags, CDN) —
   Vercel escala solo; Supabase pooler activo.
2. Si la DB sufre: subir `DATABASE_POOL_MAX` y activar read replica.
3. Poner la home en modo ISR largo temporalmente si hay degradación.

## Backups — programación vigente

| Qué | Frecuencia | Dónde | Responsable |
|---|---|---|---|
| Snapshot automático Supabase (managed) | diario | Supabase → Backups | Técnico |
| Export CSV productos+pedidos (`bun run scripts/export-csv.ts`) | mensual (día 1, 07:00) + antes de cada migración | `db/exports/` → subir a almacenamiento externo (S3/Drive) | Técnico |
| Export de consentimientos/audit (compliance LFPDPPP) | mensual, mismo script extendido | igual | Técnico |
| Verificación de restauración (drill) | trimestral | restaurar snapshot en proyecto paralelo | Técnico |

Retención: snapshots 30 días · CSV 24 meses · facturación electrónica 7 años
(SAT). **Los backups viven fuera del servidor de la tienda.**

## Chequeo post-incidente (documentar siempre)

1. Qué pasó · 2. Cuánto duró · 3. Impacto real (pedidos/usuarios) ·
4. Causa raíz · 5. Acción para que no se repita · 6. Actualizar este runbook.
