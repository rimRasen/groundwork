/**
 * Applies pending migrations from `apps/api/drizzle/`. Must run as the owner role.
 * `pnpm db:migrate` runs it against DATABASE_OWNER_URL; the test setup runs it against
 * TEST_DATABASE_OWNER_URL.
 */
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabase } from "./client.js";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function runMigrations(ownerUrl: string): Promise<void> {
  const { db, close } = createDatabase(ownerUrl, { maxConnections: 1 });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) {
    console.error("DATABASE_OWNER_URL is not set (copy .env.example to .env).");
    process.exit(1);
  }
  await runMigrations(url);
  console.log("Migrations applied.");
}
