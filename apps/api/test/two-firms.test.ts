/**
 * The two demo firms side by side, as `pnpm seed firm` and `pnpm seed second-firm` make them
 * (M17.1): neither sees the other's people, rules or work, and what the second gets to practise on.
 */
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_PASSWORD } from "../scripts/demo-password.js";
import { type DemoFirm, FIRM_STEPS, FIRST_FIRM, SECOND_FIRM, seedFirm } from "../scripts/firms.js";
import { createApp } from "../src/app.js";
import { createAuth, createAuthDatabase } from "../src/auth/auth.js";
import { createBackground } from "../src/background.js";
import { createDatabase } from "../src/db/client.js";
import { asPerson } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { answerOf, exerciseIds } from "../src/exercises/exercises.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";
import { fakeJudge } from "./fakes.js";

const WEB = "http://localhost:5173";
const owner = createDatabase(testDatabaseOwnerUrl, { maxConnections: 1 });
const main = createDatabase(testDatabaseUrl, { maxConnections: 2 });
const authDb = createAuthDatabase(testDatabaseUrl);
const background = createBackground();
const app = createApp({
  ...{
    checkDatabase: async () => true,
    db: main.db,
    ai: fakeJudge().ai,
    background,
    webOrigin: WEB,
  },
  auth: createAuth({ db: authDb.db, secret: "test-secret-".repeat(4), webOrigin: WEB }),
});

const FIRMS = [FIRST_FIRM, SECOND_FIRM] as const;
const emailsOf = ({ people }: DemoFirm) => people.map(({ email }) => email);
const byRole = ({ people }: DemoFirm, role: string) =>
  people.find((person) => person.role === role)?.email ?? "";

async function clean() {
  const slugs = FIRMS.map(({ organization }) => organization.slug);
  await owner.db.delete(s.organizations).where(inArray(s.organizations.slug, slugs));
  await owner.db.delete(s.users).where(inArray(s.users.email, FIRMS.flatMap(emailsOf)));
}

const cookies = new Map<string, string>();
async function call(email: string, method: string, path: string, body?: unknown) {
  if (!cookies.has(email)) {
    const res = await app.request("/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: WEB },
      body: JSON.stringify({ email, password: DEMO_PASSWORD }),
    });
    if (res.status !== 200) throw new Error(`${email} could not sign in: ${res.status}`);
    cookies.set(email, (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "");
  }
  return app.request(path, {
    method,
    headers: { "content-type": "application/json", origin: WEB, cookie: cookies.get(email) ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const textOf = async (email: string, path: string) => {
  const res = await call(email, "GET", path);
  if (!res.ok) throw new Error(`${email} ${path}: ${res.status}`);
  return res.text();
};

const ids: string[] = [];
const work = new Map<DemoFirm, string>();
beforeAll(async () => {
  await clean();
  for (const firm of FIRMS) {
    for (const step of FIRM_STEPS) await seedFirm(owner.db, firm, step);
  }
  for (const [firm, client, engagement] of [
    [FIRST_FIRM, "TWB", "TWB-FY26"],
    [SECOND_FIRM, "BRO", "BRO-2026-AUD"],
  ] as const) {
    const content = {
      to: { type: "client", client, name: "Dana" },
      ...{ subject: `Work of ${firm.organization.name}`, body: "Hi Dana,", attachments: [] },
    };
    const item = { type: "email", engagement, content };
    const res = await call(byRole(firm, "junior"), "POST", "/work-items", item);
    if (!res.ok) throw new Error(`${engagement}: ${res.status} ${await res.text()}`);
    work.set(firm, ((await res.json()) as { id: string }).id);
  }
  ids.push(
    ...(await owner.db.select().from(s.organizations))
      .filter(({ slug }) => FIRMS.some(({ organization }) => organization.slug === slug))
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map(({ id }) => id),
  );
}, 60_000);
afterAll(async () => {
  await background.idle();
  await clean();
  await Promise.all([owner.close(), main.close(), authDb.close()]);
});

/** What names one firm and never the other. */
const SIGNS = new Map<DemoFirm, string[]>([
  [FIRST_FIRM, ["Quillmont", "quillmont", "Tidewater", "TWB", "COMM-", "WPS", "Lena Fischer"]],
  [SECOND_FIRM, ["Tessmer", "tessmer", "Brindlecove", "BRO-", "EM-SUBJ", "TWM", "Imani Brooks"]],
]);

describe.each([
  ["the first firm", FIRST_FIRM, SECOND_FIRM],
  ["the second firm", SECOND_FIRM, FIRST_FIRM],
] as const)("%s", (_, firm, other) => {
  const paths: [string, string[]][] = [
    ["junior", ["/me", "/work-items", "/engagements", "/playbook"]],
    ["manager", ["/me", "/team/juniors", "/team/overview", "/playbook"]],
    ["admin", ["/me", "/admin/users", "/playbook"]],
  ];
  const all = paths.flatMap(([role, own]) => own.map((path) => [role, path] as const));

  it.each(all)("shows its %s nothing of the other at %s", async (role, path) => {
    const text = await textOf(byRole(firm, role), path);
    for (const sign of SIGNS.get(other) ?? []) expect(text).not.toContain(sign);
  });

  it("shows its own people, rules, clients and work", async () => {
    const [name = "", , client = "", , ruleId = ""] = SIGNS.get(firm) ?? [];
    expect(await textOf(byRole(firm, "junior"), "/work-items")).toContain(name);
    expect(await textOf(byRole(firm, "junior"), "/engagements")).toContain(client);
    expect(await textOf(byRole(firm, "junior"), "/playbook")).toContain(ruleId);
    const people = await textOf(byRole(firm, "admin"), "/admin/users");
    for (const person of firm.people) expect(people).toContain(person.name);
  });

  it("can't open the other's work or rules by their address", async () => {
    const theirs = work.get(other);
    expect((await call(byRole(firm, "junior"), "GET", `/work-items/${theirs}`)).status).toBe(404);
    const ruleOfOther = other === FIRST_FIRM ? "WP-REF-01" : "TW-ID-01";
    const res = await call(byRole(firm, "admin"), "GET", `/playbook/rules/${ruleOfOther}`);
    expect(res.status).toBe(404);
  });

  it("reads only its own rows from the database, whatever is asked", async () => {
    const [user] = await owner.db
      .select({ id: s.users.id, organizationId: s.members.organizationId })
      .from(s.users)
      .innerJoin(s.members, eq(s.members.userId, s.users.id))
      .where(eq(s.users.email, byRole(firm, "admin")));
    if (!user) throw new Error("no admin");
    const person = {
      user: { id: user.id, name: "", email: "" },
      ...{ role: "admin", organization: { id: user.organizationId, name: "", slug: "" } },
    } as unknown as Parameters<typeof asPerson>[1];
    const tables = [s.members, s.rules, s.ruleVersions, s.clients, s.engagements, s.firmStaff];
    for (const table of [...tables, s.playbookSections, s.workItems]) {
      const rows = await asPerson(main.db, person, (tx) =>
        tx.select({ firm: table.organizationId }).from(table),
      );
      expect(rows.filter((row) => row.firm !== user.organizationId)).toEqual([]);
    }
  });
});

it("stores the second firm's words for its sheets, and none for the first", async () => {
  const rows = await owner.db
    .select({ firm: s.organizations.slug, words: s.sheetWords.words, marks: s.sheetWords.marks })
    .from(s.sheetWords)
    .innerJoin(s.organizations, eq(s.organizations.id, s.sheetWords.organizationId))
    .where(inArray(s.sheetWords.organizationId, ids));
  expect(rows).toMatchObject([
    {
      firm: SECOND_FIRM.organization.slug,
      words: { parts: { objective: ["Purpose"] }, dates: "month/day/year" },
      marks: { exceptions: ["N"] },
    },
  ]);
});

it("changes nothing when it is seeded again", async () => {
  const counts = async () => {
    const tables = [s.members, s.rules, s.ruleVersions, s.clients, s.engagements, s.firmStaff];
    const all = [...tables, s.engagementWorkpapers, s.managerAssignments, s.playbookSections];
    all.push(s.sheetWords as never);
    return Promise.all(
      all.map((table) => owner.db.$count(table, inArray(table.organizationId, ids))),
    );
  };
  const before = await counts();
  expect(before.every((count) => count > 0)).toBe(true);
  for (const step of FIRM_STEPS) await seedFirm(owner.db, SECOND_FIRM, step);
  expect(await counts()).toEqual(before);
});

it("leaves every rule of the second firm unscored", async () => {
  const versions = await owner.db
    .select({ scored: s.ruleVersions.scored })
    .from(s.ruleVersions)
    .innerJoin(s.organizations, eq(s.organizations.id, s.ruleVersions.organizationId))
    .where(like(s.organizations.slug, SECOND_FIRM.organization.slug));
  expect(versions.length).toBeGreaterThanOrEqual(12);
  expect(versions.filter(({ scored }) => scored)).toEqual([]);
});

/** Today's behaviour, not the wanted one: docs/research/second-firm.md, number 26. */
it("26: offers the second firm only our drafts without any problem, about our clients", async () => {
  const { drafts } = JSON.parse(await textOf(byRole(SECOND_FIRM, "junior"), "/exercises")) as {
    drafts: { id: string; engagement: string }[];
  };
  const withoutProblem = exerciseIds().filter((id) => answerOf(id)?.reveal().length === 0);
  expect(withoutProblem.length).toBeGreaterThan(0);
  expect(drafts.map(({ id }) => id).sort()).toEqual([...withoutProblem].sort());
  const own = ["BRO-2026-AUD", "PGC-2026-AUD", "VTD-2026-AUD", "LDP-2026-AUD"];
  expect(drafts.filter(({ engagement }) => own.includes(engagement))).toEqual([]);
});
