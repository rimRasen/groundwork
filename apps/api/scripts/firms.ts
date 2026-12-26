/** The demo firms that `pnpm seed` can create, each from its own folder in data/. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePlaybookYaml, type SheetSettings } from "@groundwork/core";
import type { Database } from "../src/db/client.js";
import { sheetWords } from "../src/db/schema.js";
import { loadRegister, parseRegister } from "../src/firm/register.js";
import { type PeopleSeed, seedPeople } from "../src/people/seed.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { DEMO_PASSWORD } from "./demo-password.js";
import { DEMO_ORGANIZATION, DEMO_PEOPLE } from "./demo-people.js";
import { secondFirmSettings } from "./second-firm-settings.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
export const read = (path: string) => readFileSync(resolve(root, path), "utf8");

export const loadStandards = (documents: Record<string, string>) =>
  Object.fromEntries(Object.entries(documents).map(([key, path]) => [key, read(path)]));

export type DemoFirm = Omit<PeopleSeed, "password"> & {
  folder: string;
  /** Left out for a firm that uses our template. */
  sheets?: () => SheetSettings;
};

export const FIRST_FIRM: DemoFirm = {
  ...{ organization: DEMO_ORGANIZATION, people: DEMO_PEOPLE, folder: "data/firm" },
};

const at = (name: string) => `${name}@tessmerquayle.example`;
/** Works differently on purpose (data/second-firm/README.md, M17.1). */
export const SECOND_FIRM: DemoFirm = {
  organization: { name: "Tessmer Quayle PLLC", slug: "tessmer-quayle" },
  people: [
    { name: "Desmond Quayle", email: at("desmond"), role: "admin" },
    { name: "Renata Ocampo", email: at("renata"), role: "manager" },
    { name: "Imani Brooks", email: at("imani"), role: "junior", manager: at("renata") },
    { name: "Wyatt Sandoval", email: at("wyatt"), role: "junior", manager: at("renata") },
    { name: "Noor Rahimi", email: at("noor"), role: "junior", manager: at("renata") },
  ],
  folder: "data/second-firm",
  sheets: secondFirmSettings,
};

export const FIRM_STEPS = ["people", "register", "playbook", "sheets"] as const;
export type FirmStep = (typeof FIRM_STEPS)[number];

/**
 * One part of one firm. Safe to run again: it adds what is missing, and a changed rule becomes a
 * new version. Words for sheets that an admin changed stay as they are. Needs the owner connection. Returns the firm's id.
 */
export async function seedFirm(
  ownerDb: Database,
  firm: DemoFirm,
  step: FirmStep,
  playbookPath = `${firm.folder}/playbook.yaml`,
): Promise<string> {
  // Every step needs the organization, which comes with its people.
  const people = step === "people" ? firm.people : [];
  const { organization } = firm;
  const id = await seedPeople(ownerDb, { organization, people, password: DEMO_PASSWORD });
  if (step === "register") {
    await loadRegister(ownerDb, id, parseRegister(read(`${firm.folder}/register.yaml`)));
  }
  if (step === "playbook") {
    const playbook = parsePlaybookYaml(read(playbookPath));
    await loadPlaybook(ownerDb, id, playbook, loadStandards(playbook.documents));
  }
  if (step === "sheets" && firm.sheets) {
    await ownerDb
      .insert(sheetWords)
      .values({ organizationId: id, ...firm.sheets(), changedAt: new Date() })
      .onConflictDoNothing();
  }
  return id;
}
