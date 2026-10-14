import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

let client: postgres.Sql | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

/**
 * How we connect to Postgres. Pulled out as a pure function so it can be tested without a
 * database.
 *
 * prepare: false
 *   Neon's connection pooler (the "-pooler" host) runs PgBouncer in transaction mode, which
 *   cannot keep prepared statements between queries. With prepared statements on, queries fail
 *   with "prepared statement ... does not exist". Turning them off is always safe, and it is
 *   what lets DATABASE_URL point at the pooled host.
 *
 * ssl
 *   - localhost / 127.0.0.1 / ::1: no TLS (local development).
 *   - everything else: TLS WITH certificate and hostname verification ({ rejectUnauthorized:
 *     true }). The previous setting, { rejectUnauthorized: false }, encrypted the connection but
 *     accepted any certificate, so it did not protect against someone impersonating the database.
 *   - Escape hatch: DB_SSL_MODE=insecure restores the old no-verification behaviour (and logs
 *     a warning). Use it only if a verified connection is refused after this change, and fix the
 *     cause.
 *
 *   The explicit TLS object is used on purpose. Driver shorthands like ssl: "require" follow
 *   libpq's meaning of "require" (encrypt, but do not verify), so they do not guarantee
 *   certificate checking.
 */
export function buildPostgresOptions(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): postgres.Options<Record<string, postgres.PostgresType>> {
  let hostname = '';
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    hostname = connectionString.includes('localhost') ? 'localhost' : '';
  }
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';

  let ssl: postgres.Options<Record<string, postgres.PostgresType>>['ssl'];
  if (isLocal) {
    ssl = false;
  } else if (env.DB_SSL_MODE?.trim().toLowerCase() === 'insecure') {
    console.warn('[db] DB_SSL_MODE=insecure: database certificate is NOT being verified.');
    ssl = { rejectUnauthorized: false };
  } else {
    ssl = { rejectUnauthorized: true };
  }

  return {
    max: 1,
    idle_timeout: 10,
    connect_timeout: 10,
    prepare: false,
    ssl,
  };
}

export function getDB() {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not set. Add it in Vercel under Settings > Environment Variables (Production) and redeploy.",
      );
    }

    try {
      client = postgres(connectionString, buildPostgresOptions(connectionString));
      dbInstance = drizzle(client, { schema });
    } catch (error) {
      console.error("Database initialization failed:", error);
      throw error;
    }
  }
  return dbInstance;
}

export const db = new Proxy({} as any, {
  get(_, prop) {
    const instance = getDB();
    return Reflect.get(instance, prop);
  }
});
