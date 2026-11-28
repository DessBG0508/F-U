# Nota de esquema — Infraestructura de email (Task 1)

Esquema **aditivo** (sin pérdida de datos). dos backends con el mismo dominio:

## Prisma (SQLite — `prisma/schema.prisma`)
- `User.emailVerifiedAt DateTime?` — verificación de email tras registro (plantilla welcome).
- `EmailMessage` — cola durable (`status: pending|sent|failed|cancelled`) con reintentos
  exponenciales (`nextAttemptAt`, `attempts`/`maxAttempts`) y snapshot `html`/`text` para
  vista previa y reenvío desde `/admin/emails`. Índices: `(status, nextAttemptAt)`,
  `template`, `to`, `createdAt`, `orderId`.
- `EmailEvent` — open | click | unsubscribe por mensaje (FK a `EmailMessage`, cascade).
- `PasswordResetToken` — `tokenHash` único (sha256); el token plano nunca se guarda;
  expira en 30 min y es de un solo uso (`usedAt`). Índice `(userId, expiresAt)`.
- `CartPing` — snapshot de carrito por `sid` (sessionId anónimo `fu_anon_sid` o
  `user:<uid>`); `convertedAt` evita envíos tras checkout y `lastEmailAt` dedup 24 h.

## Supabase (PostgreSQL — `supabase/schema.sql`)
Sección `==== EMAIL INFRAESTRUCTURA: COLA + TRACKING ====` (idempotente):
`email_messages` (PK text, `to_email`, `payload` jsonb, `text_body`, …), `email_events`,
`password_reset_tokens`, `cart_pings`, `alter table users add column if not exists
email_verified_at timestamptz` y RLS habilitado **sin políticas públicas**
(solo service role: la cola procesa vía `/api/cron/*`, tracking vía `/api/mail/*`).

## Mapeo Prisma ↔ SQL
| Prisma | SQL | Nota |
|---|---|---|
| `EmailMessage.to` | `email_messages.to_email` | `to` es palabra reservada en SQL |
| `EmailMessage.text` | `email_messages.text_body` | ídem |
| `EmailMessage.payload` (String JSON) | `payload` (jsonb) | dual-backend en `src/lib/emails-store.ts` |

La cola vive en `src/lib/mail-queue.ts`; el store dual-backend en `src/lib/emails-store.ts`
(SQLite por defecto, Supabase si hay credenciales).
