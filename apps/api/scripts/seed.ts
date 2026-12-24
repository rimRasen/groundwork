/**
 * Fills the development database with the fictional firm (data/firm/README.md).
 * Safe to run again. From the repository root:
 *   pnpm seed people            the admin, manager and juniors
 *   pnpm seed register          clients, engagements, workpaper index and staff
 *   pnpm seed playbook [file]   the rules (default data/firm/playbook.yaml)
 *   pnpm seed firm              all three
 *   pnpm seed history           a separate, simulated firm: juniors with months of work
 *   pnpm seed history --remove  deletes that firm again
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePlaybookYaml } from "@groundwork/core";
import { createHistory, removeHistory } from "../simulation/history.js";
import { createDatabase } from "../src/db/client.js";
import { loadRegister, parseRegister } from "../src/firm/register.js";
import { seedPeople } from "../src/people/seed.js";
import { loadPlaybook } from "../src/playbook/playbook.js";

/** For the local demo only: these people don't exist and the script refuses production. */
const DEMO_PASSWORD = "groundwork-demo";
const at = (name: string) => `${name}@quillmont.example`;

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set (copy .env.example to .env).");
if (process.env.APP_ENV === "prod") throw new Error("The demo people are not for production.");

const [what, file] = process.argv.slice(2);
const steps = what === "firm" ? ["people", "register", "playbook"] : [what];
const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const organization = { name: "Quillmont & Ashe LLP", slug: "quillmont-ashe" };
const people = [
  { name: "Priya Nair", email: at("priya"), role: "admin" },
  { name: "Maya Okafor", email: at("maya"), role: "manager" },
  { name: "Lena Fischer", email: at("lena"), role: "junior", manager: at("maya") },
  { name: "Omar Haddad", email: at("omar"), role: "junior", manager: at("maya") },
  { name: "Chloe Martin", email: at("chloe"), role: "junior", manager: at("maya") },
] as const;

const loadStandards = (documents: Record<string, string>) =>
  Object.fromEntries(Object.entries(documents).map(([key, path]) => [key, read(path)]));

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
  console.log("history: done. The demo password is in apps/api/scripts/seed.ts.");
}

if (what === "history") {
  await history(url);
  process.exit();
}

const { db, close } = createDatabase(url, { maxConnections: 1 });
try {
  for (const step of steps) {
    // Every step needs the organization, which comes with its people.
    const wanted = step === "people" ? people : [];
    const id = await seedPeople(db, { organization, people: wanted, password: DEMO_PASSWORD });
    if (step === "register") {
      await loadRegister(db, id, parseRegister(read("data/firm/register.yaml")));
    } else if (step === "playbook") {
      const playbook = parsePlaybookYaml(read(file ?? "data/firm/playbook.yaml"));
      await loadPlaybook(db, id, playbook, loadStandards(playbook.documents));
    } else if (step !== "people") {
      throw new Error("usage: pnpm seed people | register | playbook [file] | firm | history");
    }
    console.log(`${step}: done`);
  }
  console.log("The demo password is in apps/api/scripts/seed.ts.");
} finally {
  await close();
}
