/** The people of the demo firm, and whose password is public: theirs and the simulated ones. */
import { SIMULATED } from "../simulation/history.js";
import type { Database } from "../src/db/client.js";
import { acceptPublicPassword } from "../src/people/seed.js";
import { DEMO_PASSWORD } from "./demo-password.js";

const at = (name: string) => `${name}@quillmont.example`;

export const DEMO_ORGANIZATION = { name: "Quillmont & Ashe LLP", slug: "quillmont-ashe" };
export const DEMO_PEOPLE = [
  { name: "Priya Nair", email: at("priya"), role: "admin" },
  { name: "Maya Okafor", email: at("maya"), role: "manager" },
  { name: "Lena Fischer", email: at("lena"), role: "junior", manager: at("maya") },
  { name: "Omar Haddad", email: at("omar"), role: "junior", manager: at("maya") },
  { name: "Chloe Martin", email: at("chloe"), role: "junior", manager: at("maya") },
] as const;

/** Firm by firm, whose password is the demo password. */
export const PUBLIC_PASSWORDS = [
  { slug: DEMO_ORGANIZATION.slug, emails: DEMO_PEOPLE.map(({ email }) => email) },
  SIMULATED,
];

/**
 * For firms made before people had to choose their own password (D-031): these people don't.
 * Changes nothing else, and nobody else. Returns how many it was needed for.
 */
export async function acceptDemoPasswords(owner: Database): Promise<number> {
  let count = 0;
  for (const firm of PUBLIC_PASSWORDS) {
    count += await acceptPublicPassword(owner, { ...firm, password: DEMO_PASSWORD });
  }
  return count;
}
