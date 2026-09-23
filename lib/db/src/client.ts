import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

let client: postgres.Sql | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDB() {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not set. Add it in Vercel under Settings > Environment Variables (Production) and redeploy.",
      );
    }

    try {
      client = postgres(connectionString, {
        max: 1,
        idle_timeout: 10,
        connect_timeout: 10,
        ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
      });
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
