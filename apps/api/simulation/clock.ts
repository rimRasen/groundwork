/**
 * A database connection on which it is another time (M6.6). The services ask PostgreSQL for
 * the time, `now()` and `clock_timestamp()`, so that is where it is changed: this connection
 * finds two functions of the same names first, which add an offset to the real ones. The code
 * under it runs unchanged, and every other connection keeps the real time.
 *
 * Not covered: `current_date`, which is a keyword and not a function. The checker compares it
 * with the day an audit report was signed, so the simulated firm has no signed report.
 */
import { sql } from "drizzle-orm";
import { createDatabase, type Database } from "../src/db/client.js";

const SCHEMA = "simulated_clock";

/** Needs the owner connection. The functions exist only while a simulation runs. */
export async function installClock(ownerDb: Database) {
  const offset = "make_interval(secs => current_setting('app.clock_offset')::float8)";
  await ownerDb.execute(
    sql.raw(`create schema if not exists ${SCHEMA};
      create or replace function ${SCHEMA}.now() returns timestamptz language sql stable
        as $$ select pg_catalog.now() + ${offset} $$;
      create or replace function ${SCHEMA}.clock_timestamp() returns timestamptz language sql volatile
        as $$ select pg_catalog.clock_timestamp() + ${offset} $$;
      grant usage on schema ${SCHEMA} to public;`),
  );
}

export const removeClock = (ownerDb: Database) =>
  ownerDb.execute(sql.raw(`drop schema if exists ${SCHEMA} cascade`));

/** One connection, because its time is set once for everything that follows. */
export function createSimulatedDatabase(url: string) {
  const { db, close } = createDatabase(url, {
    maxConnections: 1,
    settings: {
      search_path: `${SCHEMA}, pg_catalog, public`,
      "app.clock_offset": "0",
      // Doesn't wait for the disk at each of the thousands of commits. If the database
      // crashes in the middle, the history is written again anyway.
      synchronous_commit: "off",
    },
  });
  return {
    db,
    close,
    /** Makes it this time now. From here on the clock runs on by itself. */
    async setTime(time: Date) {
      await db.execute(sql`select set_config('app.clock_offset',
        extract(epoch from ${time.toISOString()}::timestamptz - pg_catalog.clock_timestamp())::text,
        false)`);
    },
  };
}
export type SimulatedDatabase = ReturnType<typeof createSimulatedDatabase>;
