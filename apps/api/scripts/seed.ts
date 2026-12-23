/**
 * Fills the development database with the fictional firm (data/firm/README.md).
 * Safe to run again. From the repository root:
 *   pnpm seed people            the admin, manager and juniors
 *   pnpm seed register          clients, engagements, workpaper index and staff
 *   pnpm seed playbook [file]   the rules (default data/firm/playbook.yaml)
 *   pnpm seed firm              all three
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePlaybookYaml } from "@groundwork/core";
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
      const standards = Object.entries(playbook.documents).map(([key, path]) => [key, read(path)]);
      await loadPlaybook(db, id, playbook, Object.fromEntries(standards));
    } else if (step !== "people") {
      throw new Error("usage: pnpm seed people | register | playbook [file] | firm");
    }
    console.log(`${step}: done`);
  }
  console.log("The demo password is in apps/api/scripts/seed.ts.");
} finally {
  await close();
}
