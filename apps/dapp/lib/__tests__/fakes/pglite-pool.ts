import { PGlite } from '@electric-sql/pglite'

/** A real Postgres in memory, in place of the shared pool. */
export async function usePgliteAsPool(): Promise<PGlite> {
  const db = await PGlite.create()
  process.env['DATABASE_URL'] = 'postgres://in-memory'
  Object.assign(globalThis, {
    intentPool: { query: (sql: string, params?: unknown[]) => db.query(sql, params) },
    intentAccountsSchema: undefined,
  })
  return db
}
