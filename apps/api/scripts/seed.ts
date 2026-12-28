/**
 * Fills the development database with the fictional firms (data/firm/README.md).
 * Safe to run again. From the repository root:
 *   pnpm seed people            the admin, manager and juniors
 *   pnpm seed register          clients, engagements, workpaper index and staff
 *   pnpm seed playbook [file]   the rules (default data/firm/playbook.yaml)
 *   pnpm seed firm              all of them
 *   pnpm seed second-firm       a second firm that works differently (data/second-firm/README.md)
 *   pnpm seed history           a separate, simulated firm: juniors with months of work
 *   pnpm seed history --remove  deletes that firm again
 */
import { parsePlaybookYaml } from "@groundwork/core";
import { createHistory, removeHistory } from "../simulation/history.js";
import { createDatabase } from "../src/db/client.js";
import { parseRegister } from "../src/firm/register.js";
import { DEMO_PASSWORD } from "./demo-password.js";
import { acceptDemoPasswords } from "./demo-people.js";
import {
  FIRM_STEPS,
  FIRST_FIRM,
  type FirmStep,
  loadStandards,
  read,
  SECOND_FIRM,
  seedFirm,
} from "./firms.js";

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set (copy .env.example to .env).");
if (process.env.APP_ENV === "prod") throw new Error("The demo people are not for production.");

const [what, file] = process.argv.slice(2);
const isStep = (name: string | undefined): name is FirmStep =>
  FIRM_STEPS.some((step) => step === name);

/** `file` is `--remove` or nothing. The demo firm isn't touched. */
async function history(ownerUrl: string) {
  if (file === "--remove") {
    const removed = await removeHistory(ownerUrl);
    console.log(removed ? "history: removed" : "history: there was none");
    return;
  }
  if (file !== undefined) throw new Error("usage: pnpm seed history [--remove]");
  const appUrl = process.env.DATABASE_URL;
  if (!appUrl) throw new Error("DATABASE_URL is not set (copy .env.example to .env).");
  const playbook = parsePlaybookYaml(read("data/firm/playbook.yaml"));
  const { juniors } = await createHistory({
    ownerUrl,
    appUrl,
    now: new Date(),
    password: DEMO_PASSWORD,
    playbook,
    standards: loadStandards(playbook.documents),
    register: parseRegister(read("data/firm/register.yaml")),
  });
  for (const { person, items } of juniors) {
    console.log(`${person.user.name}: ${items.length} pieces of work, ${person.user.email}`);
  }
  console.log("history: done. The demo password is in apps/api/scripts/demo-password.ts.");
}

if (what === "history") {
  await history(url);
  process.exit();
}

const firm = what === "second-firm" ? SECOND_FIRM : FIRST_FIRM;
const steps = what === "firm" || what === "second-firm" ? FIRM_STEPS : isStep(what) ? [what] : [];
if (steps.length === 0) {
  throw new Error(
    "usage: pnpm seed people | register | playbook [file] | firm | second-firm | history",
  );
}

const { db, close } = createDatabase(url, { maxConnections: 1 });
try {
  for (const step of steps) {
    await seedFirm(db, firm, step, what === "playbook" ? file : undefined);
    // Also for the simulated firm, whose history would otherwise have to be written again.
    if (step === "people") await acceptDemoPasswords(db);
    console.log(`${step}: done`);
  }
  console.log("The demo password is in apps/api/scripts/demo-password.ts.");
} finally {
  await close();
}
