/**
 * Prints whether coached problems come back, for a whole firm (M6.8). From the repository root:
 *   pnpm eval:coaching --firm simulated-history
 *   pnpm eval:coaching --firm simulated-history --rule COMM-DIS-01
 * For the project's owner. It reads as the system, writes nothing, not even a file, because
 * how coaching went is private to the juniors (D-013), and names nobody.
 */
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { createDatabase } from "../src/db/client.js";
import { asSystem } from "../src/db/request.js";
import { organizations } from "../src/db/schema.js";
import { reasonOf } from "../src/errors.js";
import { countUnscored, readHistories } from "../src/evidence/lasting.js";
import { renderCoachingReport } from "./coaching-report.js";

async function main() {
  const { values } = parseArgs({
    options: { firm: { type: "string" }, rule: { type: "string" } },
  });
  const { firm, rule } = values;
  if (!firm) throw new Error("usage: pnpm eval:coaching --firm <slug> [--rule COMM-DIS-01]");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (copy .env.example to .env).");
  const { db, close } = createDatabase(url, { maxConnections: 1 });
  try {
    const [found] = await asSystem(db, null, (tx) =>
      tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, firm)),
    );
    if (!found) throw new Error(`there is no firm "${firm}"`);
    const report = await asSystem(db, found.id, async (tx) =>
      renderCoachingReport({
        ...{ histories: await readHistories(tx), unscored: await countUnscored(tx) },
        ...{ now: new Date(), rule },
      }),
    );
    console.log(report);
  } finally {
    await close();
  }
}

main().catch((error) => {
  // Not the error itself: a failed query's message lists what was sent.
  console.error(reasonOf(error));
  process.exitCode = 1;
});
