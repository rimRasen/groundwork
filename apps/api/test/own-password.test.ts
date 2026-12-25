/**
 * Everyone chooses their own password (D-031). While the password is one an admin set, the
 * API answers nothing but who the person is, who set it, changing it and signing out.
 * Whoever got a new first password sees which admin set it, and when (D-032).
 */
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PUBLIC_PASSWORDS } from "../scripts/demo-people.js";
import { createApp } from "../src/app.js";
import { createAuth, createAuthDatabase } from "../src/auth/auth.js";
import * as s from "../src/db/schema.js";
import { acceptPublicPassword, seedPeople } from "../src/people/seed.js";
import { testDatabaseUrl } from "./env.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

const SLUG = "own-password";
const WEB = "http://localhost:5173";
const FIRST = "first-from-the-admin";
const OWN = "chosen-by-the-person";
const firm = createTestFirm(SLUG);
const { db } = firm.owner;
const authDb = createAuthDatabase(testDatabaseUrl);
/** As in production, where guessing is limited. */
const limited = createApp({
  ...{ checkDatabase: async () => true, db: firm.main.db, ai: fakeJudge().ai, webOrigin: WEB },
  auth: createAuth({
    ...{ db: authDb.db, secret: "test-secret-".repeat(4), webOrigin: WEB, limitTries: true },
  }),
});

const send = (cookie: string, method: string, path: string, body?: unknown, app = firm.app) =>
  Promise.resolve(
    app.request(path, {
      method,
      headers: { cookie, origin: WEB, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
const signIn = async (email: string, password: string) => {
  const res = await send("", "POST", "/auth/sign-in/email", { email, password });
  return { status: res.status, cookie: cookieOf(res) };
};
const change = (cookie: string, currentPassword: string, newPassword: string, app = firm.app) =>
  send(cookie, "POST", "/me/password", { currentPassword, newPassword }, app);
const reset = (who: Who, id: string | undefined, password: unknown = FIRST) =>
  firm.call(who, "PUT", `/admin/users/${id}/password`, { password });
const errorOf = async (res: Response) => {
  const { error } = (await res.json()) as { error?: { code: string } };
  return [res.status, error?.code];
};
const meOf = async (cookie: string) => {
  const res = await send(cookie, "GET", "/me");
  if (res.status !== 200) return res.status;
  return ((await res.json()) as { mustChoosePassword: boolean }).mustChoosePassword;
};
const accountOf = async (userId: string) =>
  (await db.select().from(s.accounts).where(eq(s.accounts.userId, userId)))[0];

/** Somebody the admin just added. */
const added = async (role: s.Role = "junior") => {
  const email = `${randomUUID()}@${SLUG}.test`;
  const body = { name: "Nia New", email, password: FIRST, role };
  const res = await firm.call("admin", "POST", "/admin/users", body);
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return { id, email, ...(await signIn(email, FIRST)) };
};
/** Somebody who has already chosen. */
const settled = async () => {
  const person = await added();
  const res = await change(person.cookie, FIRST, OWN);
  expect(res.status).toBe(200);
  return { ...person, cookie: cookieOf(res) };
};

beforeAll(() => firm.setUp());
afterAll(async () => {
  await authDb.close();
  await firm.tearDown();
});

describe("with a password that an admin set", () => {
  it("every route is refused but those needed to choose one", async () => {
    const allowed = [
      ...["GET /me", "GET /me/password-resets", "POST /me/password", "POST /auth/sign-out"],
      ...["GET /health", "POST /auth/sign-in/email"],
    ];
    const routes = [...new Set(firm.app.routes.map((r) => `${r.method} ${r.path}`))].filter(
      (route) => route !== "ALL /*",
    );
    expect(routes).toEqual(expect.arrayContaining(allowed));
    expect(routes.length).toBeGreaterThan(60);
    for (const role of s.role.enumValues) {
      const { cookie } = await added(role);
      for (const route of routes.filter((r) => !allowed.includes(r))) {
        const [method = "", path = ""] = route.split(" ");
        const res = await send(cookie, method, path.replace(/:\w+/g, randomUUID()));
        expect(await errorOf(res), `${role}: ${route}`).toEqual([403, "password_change_required"]);
      }
      expect(await meOf(cookie)).toBe(true);
      expect((await send(cookie, "POST", "/auth/sign-out", {})).status).toBe(200);
      expect(await meOf(cookie)).toBe(401);
    }
  }, 60_000);

  it("choosing one opens the app, and the first password no longer signs in", async () => {
    const { cookie, email } = await added();
    const res = await change(cookie, FIRST, OWN);
    // The new session's token is in the cookie only.
    expect([res.status, await res.json()]).toEqual([200, { changed: true }]);
    expect(res.headers.get("set-cookie")).toMatch(/; HttpOnly/i);
    const mine = cookieOf(res);
    expect(await meOf(mine)).toBe(false);
    expect((await send(mine, "GET", "/work-items")).status).toBe(200);
    expect((await signIn(email, FIRST)).status).toBe(401);
    const again = await signIn(email, OWN);
    expect(await meOf(again.cookie)).toBe(false);
  });
});

describe("changing the password", () => {
  it("ends the person's other sessions, and nobody else's", async () => {
    const { cookie, email } = await settled();
    const elsewhere = await signIn(email, OWN);
    expect(await meOf(elsewhere.cookie)).toBe(false);
    const res = await change(cookie, OWN, `${OWN}-2`);
    expect(res.status).toBe(200);
    expect(await meOf(elsewhere.cookie)).toBe(401);
    expect(await meOf(cookieOf(res))).toBe(false);
    expect((await firm.call("junior", "GET", "/me")).status).toBe(200);
  });

  it("needs the current password; a wrong one changes nothing", async () => {
    const { id, cookie } = await added();
    const before = await accountOf(id);
    expect(await errorOf(await change(cookie, "not-the-password", OWN))).toEqual([
      ...[422, "wrong_password"],
    ]);
    expect(await accountOf(id)).toEqual(before);
    expect(before?.ownPasswordAt).toBeNull();
    expect(await meOf(cookie)).toBe(true);
  });

  it("refuses a new one that is too short, too long or the same", async () => {
    const { cookie } = await added();
    for (const wrong of ["eleven-char", "x".repeat(129)]) {
      const res = await change(cookie, FIRST, wrong);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        error: { code: "invalid_input", fields: ["newPassword"] },
      });
    }
    expect(await errorOf(await change(cookie, FIRST, FIRST))).toEqual([422, "same_password"]);
    expect((await change(cookie, FIRST, "x".repeat(128))).status).toBe(200);
  });

  it("needs a session", async () => {
    expect(await errorOf(await change("", FIRST, OWN))).toEqual([401, "not_signed_in"]);
  });

  it("can't be used to guess the current password where tries are limited", async () => {
    const { cookie } = await added();
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++)
      statuses.push((await change(cookie, `a-wrong-guess-${i}`, OWN, limited)).status);
    expect(statuses).toEqual([422, 422, 422]);
    // Even the right one now, so that the answer gives nothing away.
    expect(await errorOf(await change(cookie, FIRST, OWN, limited))).toEqual([
      ...[429, "too_many_tries"],
    ]);
  });

  it("logs no password, also when the database fails", async () => {
    const { id, cookie } = await added();
    const logged = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const hash = (await accountOf(id))?.password ?? "";
    await db.execute(sql`create function own_password_fails() returns trigger language plpgsql as
      $$ begin raise exception 'broken for a test'; end $$`);
    await db.execute(
      sql.raw(`create trigger own_password_fails before update on accounts for each row
        when (old.user_id = '${id}') execute function own_password_fails()`),
    );
    let answers: unknown[];
    try {
      answers = [
        await errorOf(await change(cookie, "not-the-password", OWN)),
        await errorOf(await change(cookie, FIRST, OWN)),
        await errorOf(await reset("admin", id, "another-first-password")),
      ];
    } finally {
      await db.execute(sql`drop function own_password_fails() cascade`);
    }
    const lines = JSON.stringify(
      logged.flatMap((spy) =>
        spy.mock.calls.flat().map((x) => (x instanceof Error ? [x.message, x.stack, { ...x }] : x)),
      ),
    );
    for (const spy of logged) spy.mockRestore();
    expect(answers).toEqual([
      [422, "wrong_password"],
      [500, "internal_error"],
      [500, "internal_error"],
    ]);
    expect(lines).toContain("failed query");
    for (const secret of [FIRST, OWN, "not-the-password", "another-first-password", hash, "$1"])
      expect(lines).not.toContain(secret);
    // All or nothing: the session is still there, with the old password.
    expect(await meOf(cookie)).toBe(true);
    expect((await accountOf(id))?.password).toBe(hash);
  });
});

describe("a new first password", () => {
  it("ends all sessions, and the person must choose again", async () => {
    const { id, cookie, email } = await settled();
    const elsewhere = await signIn(email, OWN);
    const res = await reset("admin", id, `${FIRST}-2`);
    expect([res.status, await res.json()]).toEqual([200, { reset: true }]);
    expect([await meOf(cookie), await meOf(elsewhere.cookie)]).toEqual([401, 401]);
    expect((await signIn(email, OWN)).status).toBe(401);
    const back = await signIn(email, `${FIRST}-2`);
    expect(await meOf(back.cookie)).toBe(true);
    expect(await errorOf(await send(back.cookie, "GET", "/work-items"))).toEqual([
      ...[403, "password_change_required"],
    ]);
    expect((await change(back.cookie, `${FIRST}-2`, OWN)).status).toBe(200);
  });

  it("is refused to other roles, other firms, and for the admin's own account", async () => {
    const { id, cookie } = await settled();
    const before = await accountOf(id);
    for (const who of ["junior", "manager", "otherJunior"] as const)
      expect(await errorOf(await reset(who, id))).toEqual([403, "forbidden"]);
    expect(await errorOf(await reset("outsider", id))).toEqual([404, "person_not_found"]);
    for (const nobody of [randomUUID(), "not-an-id"])
      expect(await errorOf(await reset("admin", nobody))).toEqual([404, "person_not_found"]);
    for (const own of [firm.ids.admin, firm.ids.admin.toUpperCase()])
      expect(await errorOf(await reset("admin", own))).toEqual([409, "cannot_reset_yourself"]);
    expect(await errorOf(await reset("admin", id, "too-short"))).toEqual([422, "invalid_input"]);
    expect(await accountOf(id)).toEqual(before);
    expect(await meOf(cookie)).toBe(false);
    expect((await firm.call("admin", "GET", "/me")).status).toBe(200);
  });

  it("works for another admin of the firm", async () => {
    const { id } = await added("admin");
    expect((await reset("admin", id)).status).toBe(200);
  });
});

describe("who set a new first password", () => {
  type Reset = { admin: { name: string } | null; at: string };
  const resetsOf = async (cookie: string) => {
    const res = await send(cookie, "GET", "/me/password-resets");
    expect(res.status).toBe(200);
    return ((await res.json()) as { resets: Reset[] }).resets;
  };
  const rowsOf = (userId: string) =>
    db.select().from(s.passwordResets).where(eq(s.passwordResets.userId, userId));

  it("is told to the person, already before they choose their own", async () => {
    const { id, email } = await settled();
    const start = Date.now();
    expect((await reset("admin", id)).status).toBe(200);
    expect(await rowsOf(id)).toMatchObject([
      { organizationId: firm.organizationId, userId: id, adminId: firm.ids.admin },
    ]);
    const { cookie } = await signIn(email, FIRST);
    expect(await meOf(cookie)).toBe(true);
    const resets = await resetsOf(cookie);
    expect(resets).toEqual([{ admin: { name: "admin" }, at: expect.any(String) }]);
    // The database's clock may differ a little from this one.
    expect(Math.abs(new Date(resets[0]?.at ?? 0).getTime() - start)).toBeLessThan(60_000);
  });

  it("shows every one, newest first, also when a password was chosen in between", async () => {
    const { id, email } = await settled();
    await reset("admin", id);
    // Whoever knows the first password can do this, the admin too.
    const between = await signIn(email, FIRST);
    expect((await change(between.cookie, FIRST, OWN)).status).toBe(200);
    await reset("admin", id, `${FIRST}-2`);
    const back = await signIn(email, `${FIRST}-2`);
    const before = await resetsOf(back.cookie);
    expect(before).toHaveLength(2);
    expect(Date.parse(before[0]?.at ?? "")).toBeGreaterThan(Date.parse(before[1]?.at ?? ""));
    const res = await change(back.cookie, `${FIRST}-2`, OWN);
    expect(await resetsOf(cookieOf(res))).toEqual(before);
  });

  it("is an empty list for somebody who was only added", async () => {
    const { id, cookie } = await added();
    expect(await resetsOf(cookie)).toEqual([]);
    const res = await change(cookie, FIRST, OWN);
    expect(await resetsOf(cookieOf(res))).toEqual([]);
    expect(await rowsOf(id)).toEqual([]);
  });

  it("is told to nobody else, and needs a session", async () => {
    const { id } = await settled();
    await reset("admin", id);
    for (const who of ["admin", "manager", "junior", "outsider"] as const)
      expect(await resetsOf(firm.cookie(who)), who).toEqual([]);
    expect(await errorOf(await send("", "GET", "/me/password-resets"))).toEqual([
      ...[401, "not_signed_in"],
    ]);
  });

  it("stays without a name once the admin's account is deleted", async () => {
    const { id, email } = await settled();
    const other = await added("admin");
    const theirs = cookieOf(await change(other.cookie, FIRST, OWN));
    const path = `/admin/users/${id}/password`;
    expect((await send(theirs, "PUT", path, { password: FIRST })).status).toBe(200);
    expect((await firm.call("admin", "DELETE", `/admin/users/${other.id}`)).status).toBe(200);
    const { cookie } = await signIn(email, FIRST);
    expect(await resetsOf(cookie)).toEqual([{ admin: null, at: expect.any(String) }]);
  });

  it("is deleted with the person's account", async () => {
    const { id } = await settled();
    await reset("admin", id);
    expect(await rowsOf(id)).toHaveLength(1);
    expect((await firm.call("admin", "DELETE", `/admin/users/${id}`)).status).toBe(200);
    expect(await rowsOf(id)).toEqual([]);
  });

  it("is written with the new password or neither is: if it can't be, the old one works", async () => {
    const { id, cookie, email } = await settled();
    const before = await accountOf(id);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(sql`create function reset_row_fails() returns trigger language plpgsql as
      $$ begin raise exception 'broken for a test'; end $$`);
    let answer: unknown;
    try {
      await db.execute(
        sql.raw(`create trigger reset_row_fails before insert on password_resets for each row
          when (new.user_id = '${id}') execute function reset_row_fails()`),
      );
      answer = await errorOf(await reset("admin", id));
    } finally {
      await db.execute(sql`drop function reset_row_fails() cascade`);
      quiet.mockRestore();
    }
    expect(answer).toEqual([500, "internal_error"]);
    expect(await accountOf(id)).toEqual(before);
    expect(await rowsOf(id)).toEqual([]);
    // Not even the sessions ended.
    expect(await meOf(cookie)).toBe(false);
    expect((await signIn(email, OWN)).status).toBe(200);
    expect((await signIn(email, FIRST)).status).toBe(401);
  });

  it("is not written when the reset is refused", async () => {
    const { id } = await settled();
    for (const who of ["junior", "manager", "outsider"] as const) await reset(who, id);
    await reset("admin", id, "too-short");
    expect(await rowsOf(id)).toEqual([]);
  });
});

describe("whether somebody chose their password", () => {
  it("is out of reach of ordinary queries, an admin's included", async () => {
    const { id } = await added();
    for (const userId of [firm.ids.admin, id]) {
      await firm.main.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${userId}, true),
          set_config('app.organization_id', ${firm.organizationId}, true)`);
        expect(await tx.select({ at: s.accounts.ownPasswordAt }).from(s.accounts)).toEqual([]);
        const changed = await tx
          .update(s.accounts)
          .set({ ownPasswordAt: new Date() })
          .where(eq(s.accounts.userId, id))
          .returning();
        expect(changed).toEqual([]);
      });
    }
    expect((await accountOf(id))?.ownPasswordAt).toBeNull();
  });
});

describe("people made by a script, whose password is public on purpose", () => {
  const demo = {
    organization: { name: "Demo", slug: `${SLUG}-demo` },
    people: [{ name: "Demo", email: `demo@${SLUG}.test`, role: "junior" }],
    password: "a-public-password",
  } as const;
  const demoAccount = async () => {
    const [user] = await db.select().from(s.users).where(eq(s.users.email, demo.people[0].email));
    return { id: user?.id ?? "", at: (await accountOf(user?.id ?? ""))?.ownPasswordAt };
  };

  it("count as having chosen, also those who were there before, and only those", async () => {
    await seedPeople(db, demo);
    const { id, at } = await demoAccount();
    expect(at).toBeInstanceOf(Date);
    const other = await added();
    const emptied = { ownPasswordAt: null };
    await db.update(s.accounts).set(emptied).where(eq(s.accounts.userId, id));
    // The other parts of `pnpm seed` come without people and mark nobody.
    await seedPeople(db, { ...demo, people: [] });
    expect((await demoAccount()).at).toBeNull();
    await seedPeople(db, demo);
    const marked = (await demoAccount()).at;
    expect(marked).toBeInstanceOf(Date);
    await seedPeople(db, demo);
    expect((await demoAccount()).at).toEqual(marked);
    expect((await accountOf(other.id))?.ownPasswordAt).toBeNull();
  });

  it("must choose if an admin gave them another password since", async () => {
    await seedPeople(db, demo);
    const { id } = await demoAccount();
    const { password } = (await accountOf((await added()).id)) ?? {};
    await db
      .update(s.accounts)
      .set({ password, ownPasswordAt: null })
      .where(eq(s.accounts.userId, id));
    await seedPeople(db, demo);
    expect((await demoAccount()).at).toBeNull();
  });

  it("are named one by one, so nobody whom an admin added to their firm is accepted", async () => {
    const organization = { name: "Named", slug: `${SLUG}-named` };
    const { slug } = organization;
    const [named, extra] = [`named@${SLUG}.test`, `extra@${SLUG}.test`];
    const people = [named, extra].map((email) => ({ name: email, email, role: "junior" as const }));
    await seedPeople(db, { organization, people, password: demo.password });
    const emails = [named, `nobody@${SLUG}.test`];
    const accounts = db.select({ id: s.members.userId }).from(s.members);
    const ofFirm = accounts
      .innerJoin(s.organizations, eq(s.organizations.id, s.members.organizationId))
      .where(eq(s.organizations.slug, slug));
    await db
      .update(s.accounts)
      .set({ ownPasswordAt: null })
      .where(inArray(s.accounts.userId, ofFirm));
    const accept = (over = {}) =>
      acceptPublicPassword(db, { slug, emails, password: demo.password, ...over });
    // The same address in another firm, and another password, are somebody else's.
    expect(await accept({ slug: SLUG })).toBe(0);
    expect(await accept({ password: "another-password" })).toBe(0);
    expect(await accept()).toBe(1);
    expect(await accept()).toBe(0);
    const waiting = await db
      .select({ email: s.users.email })
      .from(s.accounts)
      .innerJoin(s.users, eq(s.users.id, s.accounts.userId))
      .where(and(isNull(s.accounts.ownPasswordAt), inArray(s.users.email, [named, extra])));
    expect(waiting).toEqual([{ email: extra }]);
  });

  it("are the five of the demo firm and the seven of the simulated one", () => {
    expect(PUBLIC_PASSWORDS.map(({ slug, emails }) => [slug, emails.length])).toEqual([
      ["quillmont-ashe", 5],
      ["simulated-history", 7],
    ]);
  });
});
