/** An admin deletes a person, through real HTTP requests (M3.8). */
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as s from "../src/db/schema.js";
import { deletePerson } from "../src/people/people.js";
import { tablesContaining } from "./db/fixture.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("delete-person");
beforeEach(() => firm.setUp());
afterAll(() => firm.tearDown());

const remove = (who: Who, id: string) => firm.call(who, "DELETE", `/admin/users/${id}`);
const exists = async (who: Who) =>
  (await firm.owner.db.select().from(s.users).where(eq(s.users.id, firm.ids[who]))).length === 1;

describe("DELETE /admin/users/:id", () => {
  it("removes the person, everything of theirs, and their session at once", async () => {
    const id = firm.ids.otherJunior;
    const [client] = await firm.owner.db
      .insert(s.clients)
      .values({ organizationId: firm.organizationId, code: "TWB", name: "Bakery" })
      .returning();
    await firm.owner.db.insert(s.engagements).values({
      organizationId: firm.organizationId,
      clientId: client?.id ?? "",
      code: "TWB-FY26",
      periodEnd: "2026-12-31",
    });
    const created = await firm.call("otherJunior", "POST", "/work-items", {
      type: "email",
      engagement: "TWB-FY26",
      content: {
        to: { type: "client", client: "TWB", name: "Sam" },
        subject: "Hello",
        body: "green giraffe invoice",
        attachments: [],
      },
    });
    expect(created.status).toBe(201);
    expect((await firm.call("otherJunior", "GET", "/me")).status).toBe(200);
    expect(await tablesContaining(firm.owner.db, "green giraffe invoice")).toHaveLength(1);

    const res = await remove("admin", id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });

    expect((await firm.call("otherJunior", "GET", "/me")).status).toBe(401);
    expect(await tablesContaining(firm.owner.db, id)).toEqual([]);
    expect(await tablesContaining(firm.owner.db, "otherjunior@delete-person.test")).toEqual([]);
    expect(await tablesContaining(firm.owner.db, "green giraffe invoice")).toEqual([]);
    expect(await exists("junior")).toBe(true);
    expect((await remove("admin", id)).status).toBe(404);
  });

  it("is for admins only", async () => {
    for (const who of ["junior", "manager"] as const) {
      expect((await remove(who, firm.ids.otherJunior)).status).toBe(403);
    }
    expect(await exists("otherJunior")).toBe(true);
  });

  it("doesn't find people of another organization, or a made-up id", async () => {
    for (const id of [firm.ids.outsider, "00000000-0000-4000-8000-000000000000", "nope"]) {
      const res = await remove("admin", id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: { code: "person_not_found" } });
    }
    expect(await exists("outsider")).toBe(true);
    expect((await remove("outsider", firm.ids.junior)).status).toBe(404);
    expect(await exists("junior")).toBe(true);
  });

  it("refuses admins who delete themselves, however the id is written", async () => {
    for (const id of [firm.ids.admin, firm.ids.admin.toUpperCase()]) {
      const res = await remove("admin", id);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: "cannot_delete_yourself" } });
    }
    expect(await exists("admin")).toBe(true);
  });

  it("leaves one admin when two delete each other at the same moment", async () => {
    const { organizationId, ids } = firm;
    await firm.owner.db
      .update(s.members)
      .set({ role: "admin" })
      .where(eq(s.members.userId, ids.manager));
    const person = (who: "admin" | "manager") => ({
      user: { id: ids[who], name: who, email: "" },
      organization: { id: organizationId, name: "" },
      role: "admin" as const,
    });
    const results = await Promise.allSettled([
      deletePerson(firm.main.db, person("admin"), ids.manager),
      deletePerson(firm.main.db, person("manager"), ids.admin),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect([await exists("admin"), await exists("manager")].filter(Boolean)).toHaveLength(1);
  });
});
