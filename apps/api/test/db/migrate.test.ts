import { expect, it } from "vitest";
import { runMigrations } from "../../src/db/migrate.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "../env.js";

// Browser test files and `pnpm db:migrate` can prepare one database at the same moment. Without
// taking turns PostgreSQL refuses one of them: "tuple concurrently updated".
it("lets several processes migrate the same database at once", { timeout: 60_000 }, async () => {
  for (let round = 0; round < 3; round++) {
    const all = Array.from({ length: 5 }, () =>
      runMigrations(testDatabaseOwnerUrl, testDatabaseUrl),
    );
    const failed = (await Promise.allSettled(all)).filter(({ status }) => status === "rejected");
    expect(failed).toEqual([]);
  }
});
