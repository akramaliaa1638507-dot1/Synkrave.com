import { pgTable } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getEnv } from '../../../src/config/env';

const globalPool = globalThis as unknown as { pool: Pool | undefined };

const databaseUrl = process.env.DATABASE_URL || '';

if (!globalPool.pool) {
  globalPool.pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  });
}

export const pool = globalPool.pool;
export const db = drizzle(pool);
