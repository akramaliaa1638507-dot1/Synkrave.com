import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

let client: postgres.Sql | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDB() {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/synkrave";
    
    try {
      client = postgres(connectionString, { 
        max: process.env.DB_MAX_CONNECTIONS ? parseInt(process.env.DB_MAX_CONNECTIONS) : 10,
        ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false }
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
