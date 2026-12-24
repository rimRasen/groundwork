/**
 * Runs a background job by hand, as the app role, like the API does on its schedule. From
 * the repository root:
 *   pnpm job snapshot                    every finished month that has no numbers yet
 *   pnpm job snapshot --month 2026-11    only this month
 * Safe to run again: a month that was written never changes.
 */
import { parseArgs } from "node:util";
import { createDatabase } from "../src/db/client.js";
import { reasonOf } from "../src/errors.js";
import { runSnapshots } from "../src/evidence/snapshots.js";

const USAGE = "usage: pnpm job snapshot [--month 2026-11]";

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { month: { type: "string" } },
  });
  if (positionals.length !== 1 || positionals[0] !== "snapshot") throw new Error(USAGE);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (copy .env.example to .env).");
  const { db, close } = createDatabase(url, { maxConnections: 1 });
  try {
    const { written } = await runSnapshots(db, new Date(), values.month);
    console.log(`snapshot: wrote ${written} month-end numbers`);
  } finally {
    await close();
  }
}

main().catch((error) => {
  // Not the error itself: a failed query's message lists what was sent.
  console.error(reasonOf(error));
  process.exitCode = 1;
});
