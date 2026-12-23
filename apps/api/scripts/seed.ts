/**
 * Fills the development database with the fictional firm (data/firm/README.md).
 * Run: `pnpm seed people`. Safe to run again.
 */
import { createDatabase } from "../src/db/client.js";
import { seedPeople } from "../src/people/seed.js";

/** For the local demo only: these people don't exist and the script refuses production. */
const DEMO_PASSWORD = "groundwork-demo";
const at = (name: string) => `${name}@quillmont.example`;

const url = process.env.DATABASE_OWNER_URL;
if (!url) throw new Error("DATABASE_OWNER_URL is not set (copy .env.example to .env).");
if (process.env.APP_ENV === "prod") throw new Error("The demo people are not for production.");

const what = process.argv[2];
const { db, close } = createDatabase(url, { maxConnections: 1 });
try {
  if (what !== "people") throw new Error("usage: pnpm seed people");
  await seedPeople(db, {
    organization: { name: "Quillmont & Ashe LLP", slug: "quillmont-ashe" },
    password: DEMO_PASSWORD,
    people: [
      { name: "Priya Nair", email: at("priya"), role: "admin" },
      { name: "Maya Okafor", email: at("maya"), role: "manager" },
      { name: "Lena Fischer", email: at("lena"), role: "junior", manager: at("maya") },
      { name: "Omar Haddad", email: at("omar"), role: "junior", manager: at("maya") },
      { name: "Chloe Martin", email: at("chloe"), role: "junior", manager: at("maya") },
    ],
  });
  console.log("People are in place. The demo password is in apps/api/scripts/seed.ts.");
} finally {
  await close();
}
