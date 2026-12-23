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

export async function runMigrations(ownerUrl: string, appUrl: string): Promise<void> {
  const { db, close } = createDatabase(ownerUrl, { maxConnections: 1 });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
  await setUpJobs(ownerUrl, appUrl);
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
