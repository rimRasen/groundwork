/**
 * A small firm with real sign-ins, for tests that go through HTTP. Each test file uses
 * its own name, so files can run at the same time.
 */
import { eq, like, or } from "drizzle-orm";
import type { AiClient } from "../src/ai/client.js";
import { createApp } from "../src/app.js";
import { createAuth, createAuthDatabase } from "../src/auth/auth.js";
import { createBackground } from "../src/background.js";
import { createDatabase } from "../src/db/client.js";
import { organizations, users } from "../src/db/schema.js";
import { seedPeople } from "../src/people/seed.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";
import { fakeJudge } from "./fakes.js";

const WEB = "http://localhost:5173";
const PASSWORD = "correct-horse-battery";
const PEOPLE = {
  admin: "admin",
  manager: "manager",
  otherManager: "manager",
  junior: "junior",
  otherJunior: "junior",
} as const;
export type Who = keyof typeof PEOPLE | "outsider";

/** Unless the test brings its own model, every AI-judged rule is followed. */
export function createTestFirm(slug: string, ai: AiClient = fakeJudge().ai) {
  const owner = createDatabase(testDatabaseOwnerUrl, { maxConnections: 2 });
  const main = createDatabase(testDatabaseUrl, { maxConnections: 4 });
  const authDb = createAuthDatabase(testDatabaseUrl);
  const background = createBackground();
  const app = createApp({
    checkDatabase: async () => true,
    db: main.db,
    ai,
    background,
    webOrigin: WEB,
    auth: createAuth({ db: authDb.db, secret: "test-secret-".repeat(4), webOrigin: WEB }),
  });
  const cookies = new Map<Who, string>();
  const email = (who: Who) => `${who.toLowerCase()}@${slug}.test`;

  const clean = async () => {
    await owner.db.delete(organizations).where(like(organizations.slug, `${slug}%`));
    await owner.db.delete(users).where(like(users.email, `%@${slug}.test`));
  };
  const signIn = async (who: Who) => {
    const res = await app.request("/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: WEB },
      body: JSON.stringify({ email: email(who), password: PASSWORD }),
    });
    if (res.status !== 200) throw new Error(`${who} could not sign in: ${res.status}`);
    cookies.set(who, (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "");
  };

  const firm = {
    app,
    /** `idle()` waits for the model's part of the checks. */
    background,
    owner,
    main,
    organizationId: "",
    /** User ids by role name. */
    ids: {} as Record<Who, string>,
    async setUp() {
      await clean();
      const organization = { name: slug, slug };
      firm.organizationId = await seedPeople(owner.db, {
        organization,
        password: PASSWORD,
        people: Object.entries(PEOPLE).map(([who, role]) => ({
          name: who,
          email: email(who as Who),
          role,
          ...(who === "junior" ? { manager: email("manager") } : {}),
        })),
      });
      await seedPeople(owner.db, {
        organization: { name: `${slug} other`, slug: `${slug}-other` },
        password: PASSWORD,
        people: [{ name: "outsider", email: email("outsider"), role: "admin" }],
      });
      const all = [...Object.keys(PEOPLE), "outsider"] as Who[];
      for (const user of await owner.db
        .select()
        .from(users)
        .where(or(...all.map((who) => eq(users.email, email(who)))))) {
        firm.ids[user.name as Who] = user.id;
      }
      await Promise.all(all.map(signIn));
    },
    async tearDown() {
      await background.idle();
      await clean();
      await Promise.all([owner.close(), main.close(), authDb.close()]);
    },
    /** For a request that `call` can't make. */
    cookie: (who: Who) => cookies.get(who) ?? "",
    /** One request as this person, or as nobody. */
    call(who: Who | undefined, method: string, path: string, body?: unknown) {
      const isForm = body instanceof FormData;
      return Promise.resolve(
        app.request(path, {
          method,
          headers: {
            cookie: (who && cookies.get(who)) ?? "",
            origin: WEB,
            ...(isForm || body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
        }),
      );
    },
  };
  return firm;
}
