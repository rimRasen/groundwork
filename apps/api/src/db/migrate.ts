/**
 * Applies pending migrations from `apps/api/drizzle/`, then prepares the job queue. Must
 * run as the owner role. `pnpm db:migrate` runs it against DATABASE_OWNER_URL; the test setup
 * runs it against TEST_DATABASE_OWNER_URL. The app's own URL only names the role that gets
 * access to the job queue.
 */
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { setUpJobs } from "../jobs/setup.js";
import { createDatabase } from "./client.js";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

/**
 * Whoever comes second waits: two processes at once would get in each other's way, and
 * PostgreSQL would refuse one ("tuple concurrently updated"). The lock belongs to this one
 * connection, so it ends with it, also when the process is killed.
 */
export async function runMigrations(ownerUrl: string, appUrl: string): Promise<void> {
  const { db, sql, close } = createDatabase(ownerUrl, { maxConnections: 1 });
  try {
    await sql`select pg_advisory_lock(hashtext('groundwork-migrate'))`;
    await migrate(db, { migrationsFolder });
    await setUpJobs(ownerUrl, appUrl);
  } finally {
    await close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.DATABASE_OWNER_URL;
  const appUrl = process.env.DATABASE_URL;
  if (!url || !appUrl) {
    console.error("DATABASE_OWNER_URL or DATABASE_URL is not set (copy .env.example to .env).");
    process.exit(1);
  }
  await runMigrations(url, appUrl);
  console.log("Migrations applied.");
}
