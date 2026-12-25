/**
 * Runs queries as one person. Row-level security reads these settings, so everything a
 * request does with the database must go through here. They last for the transaction only
 * and can't leak into the next request on the same connection.
 */
import { sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "./client.js";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function asPerson<T>(
  db: Database,
  person: Person,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${person.user.id}, true),
      set_config('app.organization_id', ${person.organization.id}, true)`);
    return fn(tx);
  });
}

/** A database, or a transaction to nest in. */
export type CanTransact = Pick<Database, "transaction">;

/**
 * Runs queries as a background job, for one organization at a time. With `null` it can only
 * read the list of organizations. A person uses `asPerson`. The requests that need this are an
 * admin's decisions about a dispute (disputes.ts) and about a missed problem (missed.ts): they
 * read or change what no admin may.
 */
export function asSystem<T>(
  db: CanTransact,
  organizationId: string | null,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.actor', 'system', true),
      set_config('app.organization_id', ${organizationId ?? ""}, true)`);
    return fn(tx);
  });
}
