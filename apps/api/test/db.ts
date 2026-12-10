/**
 * Test helpers for the database. `testDb` connects as the app role, like the API does.
 * `rollbackAfter` runs a function in a transaction and always rolls it back, so tests
 * leave no data behind.
 */
import { createDatabase, type Database } from "../src/db/client.js";
import { testDatabaseUrl } from "./env.js";

export const testDb = createDatabase(testDatabaseUrl, { maxConnections: 2 });

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

class Rollback extends Error {}

export async function rollbackAfter(fn: (tx: Transaction) => Promise<void>): Promise<void> {
  try {
    await testDb.db.transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}
