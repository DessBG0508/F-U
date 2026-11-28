import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * AUDITORÍA B13 — observabilidad de queries en la capa Prisma.
 *
 *  · Timing de TODA operación de modelo vía $extends: si supera
 *    PRISMA_SLOW_QUERY_MS (default 1000 ms) se registra y se envía a
 *    Sentry (captureError) — mismo umbral que la capa pg (src/lib/pg.ts).
 *  · 'log: query' solo en desarrollo (en producción sería ruido y coste).
 */
const SLOW_QUERY_MS = Number(process.env.PRISMA_SLOW_QUERY_MS ?? 1000)

function createClient(): PrismaClient {
  const base = new PrismaClient({
    log:
      process.env.NODE_ENV === 'production'
        ? ['error', 'warn']
        : ['error', 'warn', 'query'],
  })

  return base.$extends({
    query: {
      $allOperations({ operation, model, args, query }) {
        const start = Date.now()
        return query(args).then((result: unknown) => {
          const ms = Date.now() - start
          if (ms > SLOW_QUERY_MS) {
            const label = `${model ?? 'raw'}.${operation}`
            console.warn(
              `[prisma slow-query] ${label} tardó ${ms}ms (umbral ${SLOW_QUERY_MS}ms)`
            )
            void import('@/lib/monitoring').then(({ captureError }) =>
              captureError(new Error(`Prisma slow query: ${label} ${ms}ms`), {
                tags: { kind: 'slow-query', label },
              })
            )
          }
          return result
        })
      },
    },
  }) as unknown as PrismaClient
}

export const db = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
