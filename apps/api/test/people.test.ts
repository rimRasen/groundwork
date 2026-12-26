/** Sign-in, roles and people (M3.1), through real HTTP requests against the test database. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, createAuthDatabase } from "../src/auth/auth.js";
import { createDatabase } from "../src/db/client.js";
import * as s from "../src/db/schema.js";
import { seedPeople } from "../src/people/seed.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";
import { fakeJudge } from "./fakes.js";

const owner = createDatabase(testDatabaseOwnerUrl, { maxConnections: 1 });
const main = createDatabase(testDatabaseUrl, { maxConnections: 4 });
const authDb = createAuthDatabase(testDatabaseUrl);
const WEB = "http://localhost:5173";
const appWith = ({ webOrigin = WEB, limitTries = false, ai = fakeJudge().ai } = {}) =>
  createApp({
    checkDatabase: async () => true,
    db: main.db,
    auth: createAuth({
      ...{ db: authDb.db, secret: "test-secret-".repeat(4) },
      ...{ webOrigin, limitTries },
    }),
    ai,
    webOrigin,
  });
const app = appWith();
const signInFor = async (to: typeof app, origin = WEB) =>
  to.request("/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: "junior@people.test", password }),
  });
const password = "correct-horse-battery";
const slug = "people-test";

const clean = async () => {
  await owner.db.execute(sql`delete from users where email like '%@people.test'`);
  await owner.db.execute(sql`delete from organizations where slug like 'people-test%'`);
};
const signIn = async (email: string, secret = password) => {
  const res = await app.request("/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5173" },
    body: JSON.stringify({ email, password: secret }),
  });
  return { status: res.status, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
};
const call = (cookie: string, method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { cookie, "content-type": "application/json", origin: "http://localhost:5173" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const cookies: Record<string, string> = {};
const ids: Record<string, string> = {};

beforeAll(async () => {
  await clean();
  const people = [
    { name: "Ada Admin", email: "admin@people.test", role: "admin" },
    { name: "Mia Manager", email: "manager@people.test", role: "manager" },
    { name: "Max Manager", email: "manager2@people.test", role: "manager" },
    {
      name: "Jo Junior",
      email: "junior@people.test",
      role: "junior",
      manager: "manager@people.test",
    },
    { name: "Jan Junior", email: "junior2@people.test", role: "junior" },
  ] as const;
  await seedPeople(owner.db, { organization: { name: "People Test", slug }, people, password });
  await seedPeople(owner.db, {
    organization: { name: "Other", slug: `${slug}-other` },
    people: [{ name: "Oz Other", email: "other@people.test", role: "admin" }],
    password,
  });
  for (const row of await owner.db.select().from(s.users))
    ids[row.email.split("@")[0] ?? ""] = row.id;
  for (const who of ["admin", "manager", "manager2", "junior", "junior2", "other"])
    cookies[who] = (await signIn(`${who}@people.test`)).cookie;
});
afterAll(async () => {
  await clean();
  await Promise.all([owner.close(), main.close(), authDb.close()]);
});
const as = (who: string) => cookies[who] ?? "";

describe("signing in", () => {
  it("tells the app who is signed in, their organization and role", async () => {
    const res = await call(as("junior"), "GET", "/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      user: { name: "Jo Junior", email: "junior@people.test" },
      organization: { name: "People Test" },
      role: "junior",
    });
  });

  it("refuses a wrong password, no session, and a made-up session", async () => {
    expect((await signIn("junior@people.test", "wrong-password")).status).toBe(401);
    for (const cookie of ["", "better-auth.session_token=made-up"]) {
      const res = await call(cookie, "GET", "/me");
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: { code: "not_signed_in" } });
    }
  });

  it("ends the session on sign-out", async () => {
    const { cookie } = await signIn("junior2@people.test");
    expect((await call(cookie, "POST", "/auth/sign-out", {})).status).toBe(200);
    expect((await call(cookie, "GET", "/me")).status).toBe(401);
  });

  it("has no public sign-up", async () => {
    const body = { name: "X", email: "x@people.test", password };
    expect((await call("", "POST", "/auth/sign-up/email", body)).status).toBeGreaterThanOrEqual(
      400,
    );
  });

  it("offers nothing of the sign-in library but signing in and out", async () => {
    // Its other endpoints would let people rename themselves or read their session token.
    for (const [method, path] of [
      ["GET", "/auth/get-session"],
      ["GET", "/auth/list-sessions"],
      ["POST", "/auth/update-user"],
      ["POST", "/auth/change-password"],
      ["POST", "/auth/change-email"],
      ["POST", "/auth/sign-up/email"],
      ["POST", "/auth/sign-in/social"],
    ] as const) {
      const body = method === "POST" ? { name: "Ada Admin" } : undefined;
      expect((await call(as("junior"), method, path, body)).status, path).toBe(404);
    }
    expect(await (await call(as("junior"), "GET", "/me")).json()).toMatchObject({
      user: { name: "Jo Junior" },
    });
  });

  it("says which companies get the text of work, and none when it stays here", async () => {
    const me = async (to: typeof app) =>
      (await to.request("/me", { headers: { cookie: as("junior") } })).json();
    expect(await me(app)).toMatchObject({ textGoesTo: [] });
    const live = appWith({ ai: { ...fakeJudge().ai, textGoesTo: ["Google"] } });
    expect(await me(live)).toMatchObject({ role: "junior", textGoesTo: ["Google"] });
  });

  it("gives a cookie that scripts can't read and other sites don't send", async () => {
    const res = await signInFor(app);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/; HttpOnly/i);
    // Nor from the answer, where the sign-in library repeats the token.
    expect(await res.json()).toEqual({});
    expect(cookie).toMatch(/; SameSite=Lax/i);
    // Over https it is sent encrypted only.
    const hosted = appWith({ webOrigin: "https://groundwork.example" });
    const secure = await signInFor(hosted, "https://groundwork.example");
    expect(secure.headers.get("set-cookie")).toMatch(/^__Secure-.*; Secure/i);
  });

  it("is refused after a few tries in a row where that is switched on", async () => {
    const limited = appWith({ limitTries: true });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await signInFor(limited)).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it("follows a changed role and a removed membership at once", async () => {
    const member = sql`user_id = ${ids.junior2}`;
    const me = async () => (await call(as("junior2"), "GET", "/me")).json();
    try {
      await owner.db.execute(sql`update members set role = 'manager' where ${member}`);
      expect(await me()).toMatchObject({ role: "manager" });
      expect((await call(as("junior2"), "GET", "/work-items")).status).toBe(403);
      expect((await call(as("junior2"), "GET", "/team/juniors")).status).toBe(200);
      const [row] = await owner.db.execute(sql`delete from members where ${member} returning *`);
      expect(await me()).toEqual({ error: { code: "not_signed_in" } });
      await owner.db.execute(sql`insert into members (organization_id, user_id, role)
        values (${row?.organization_id}, ${ids.junior2}, 'junior')`);
    } finally {
      await owner.db.execute(sql`update members set role = 'junior' where ${member}`);
    }
    expect(await me()).toMatchObject({ role: "junior" });
  });

  it("keeps password hashes out of reach of ordinary queries", async () => {
    expect(await main.db.select().from(s.accounts)).toEqual([]);
    expect(await main.db.select().from(s.sessions)).toEqual([]);
  });
});

describe("roles", () => {
  const adminOnly = [
    ["GET", "/admin/users"],
    ["POST", "/admin/users"],
    ["POST", "/admin/assignments"],
  ] as const;
  it.each(["junior", "manager"])("a %s can't call admin endpoints", async (who) => {
    for (const [method, path] of adminOnly) {
      const res = await call(as(who), method, path, method === "POST" ? {} : undefined);
      expect(res.status, path).toBe(403);
      expect(await res.json()).toEqual({ error: { code: "forbidden" } });
    }
  });

  it("only managers call manager endpoints, and see only their own juniors", async () => {
    expect((await call(as("junior"), "GET", "/team/juniors")).status).toBe(403);
    const names = async (who: string) => {
      const res = await call(as(who), "GET", "/team/juniors");
      return ((await res.json()) as { juniors: { name: string }[] }).juniors.map((j) => j.name);
    };
    expect(await names("manager")).toEqual(["Jo Junior"]);
    expect(await names("manager2")).toEqual([]);
  });
});

describe("admins", () => {
  it("add a person who can then sign in", async () => {
    const body = { name: "Nia New", email: "New@People.test", password, role: "junior" };
    expect((await call(as("admin"), "POST", "/admin/users", body)).status).toBe(201);
    const { cookie } = await signIn("new@people.test");
    expect(await (await call(cookie, "GET", "/me")).json()).toMatchObject({ role: "junior" });
    const again = await call(as("admin"), "POST", "/admin/users", body);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: { code: "email_taken" } });
  });

  it("see their own organization's people only", async () => {
    const res = await call(as("other"), "GET", "/admin/users");
    const { users } = (await res.json()) as { users: { email: string }[] };
    expect(users.map((u) => u.email)).toEqual(["other@people.test"]);
  });

  it("assign a junior to a manager, once, and only with the right roles", async () => {
    const assign = (managerId?: string, juniorId?: string, who = "admin") =>
      call(as(who), "POST", "/admin/assignments", { managerId, juniorId });
    expect((await assign(ids.manager2, ids.junior2)).status).toBe(201);
    expect((await assign(ids.manager2, ids.junior2)).status).toBe(201);
    expect((await assign(ids.junior, ids.junior2)).status).toBe(422);
    expect((await assign(ids.manager, ids.junior, "other")).status).toBe(422);
    const res = await call(as("manager2"), "GET", "/team/juniors");
    expect(await res.json()).toMatchObject({ juniors: [{ name: "Jan Junior" }] });
  });

  it("get a clear code for invalid input", async () => {
    const res = await call(as("admin"), "POST", "/admin/users", { email: "nope" });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_input" } });
  });
});
