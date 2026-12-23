/** Runs once before the API's tests: brings the test database up to the latest migration. */
import { createDatabase, isDatabaseReachable } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";

export default async function setup(): Promise<void> {
  const probe = createDatabase(testDatabaseOwnerUrl, {
    maxConnections: 1,
    connectTimeoutSeconds: 5,
  });
  const reachable = await isDatabaseReachable(probe.sql);
  await probe.close();
  if (!reachable) {
    throw new Error(
      "The test database is not reachable. Start it with `docker compose up -d db` " +
        "(or set TEST_DATABASE_URL and TEST_DATABASE_OWNER_URL).",
    );
  }
  await runMigrations(testDatabaseOwnerUrl, testDatabaseUrl);
}
