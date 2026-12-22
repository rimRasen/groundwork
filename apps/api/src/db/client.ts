/**
 * Database connections. The API connects as the restricted app role (DATABASE_URL);
 * only migrations use the owner role (DATABASE_OWNER_URL). See T-002.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export type DatabaseOptions = {
  maxConnections?: number;
  connectTimeoutSeconds?: number;
  /** PostgreSQL settings that hold for every query on these connections. */
  settings?: Record<string, string>;
};

export function createDatabase(url: string, options: DatabaseOptions = {}) {
  const sql = postgres(url, {
    max: options.maxConnections ?? 10,
    connect_timeout: options.connectTimeoutSeconds ?? 10,
    onnotice: () => {},
    ...(options.settings ? { connection: options.settings } : {}),
  });
  const db = drizzle({ client: sql, schema, casing: "snake_case" });
  return { db, sql, close: () => sql.end({ timeout: 5 }) };
}

export type Database = ReturnType<typeof createDatabase>["db"];
export type Sql = ReturnType<typeof createDatabase>["sql"];

/** True when a trivial query succeeds. Used by /health. */
export async function isDatabaseReachable(sql: Sql): Promise<boolean> {
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  }
}
