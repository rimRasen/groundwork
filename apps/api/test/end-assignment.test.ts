/** An admin ends an assignment, through real HTTP requests (M3.2). */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { asPerson } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("end-assignment");
beforeEach(() => firm.setUp());
afterAll(() => firm.tearDown());

const end = (who: Who, managerId: string, juniorId: string) =>
  firm.call(who, "DELETE", `/admin/assignments/${managerId}/${juniorId}`);
const isAssigned = async (managerId: string, juniorId: string) =>
  (
    await firm.owner.db
      .select()
      .from(s.managerAssignments)
      .where(
        and(
          eq(s.managerAssignments.managerId, managerId),
          eq(s.managerAssignments.juniorId, juniorId),
        ),
      )
  ).length === 1;

/** Gives the junior a finished month and a report, the data a manager may read. */
async function addProgress() {
  const mine = { organizationId: firm.organizationId, juniorId: firm.ids.junior };
  const [skill] = await firm.owner.db
    .insert(s.skills)
    .values({
      organizationId: firm.organizationId,
      key: "tone",
      area: "Communication",
      name: "Tone",
      description: "Tone",
    })
    .returning();
  await firm.owner.db.insert(s.skillSnapshots).values({
    ...mine,
    skillId: skill?.id ?? "",
    month: "2026-11-01",
    opportunities: 5,
    problems: 1,
    trend: "not_enough_evidence",
  });
  await firm.owner.db.insert(s.readinessReports).values({
    ...mine,
    managerId: firm.ids.manager,
    periodStart: "2026-11-01",
    periodEnd: "2026-11-30",
    content: {},
  });
}

/** What the database lets this manager read about juniors, as the API connects to it. */
async function readableBy(who: "manager" | "otherManager") {
  const person = {
    user: { id: firm.ids[who], name: who, email: "" },
    organization: { id: firm.organizationId, name: "" },
    role: "manager" as const,
  };
  const rows = await asPerson(firm.main.db, person, async (tx) => ({
    snapshots: await tx.select().from(s.skillSnapshots),
    reports: await tx.select().from(s.readinessReports),
  }));
  const res = await firm.call(who, "GET", "/team/juniors");
  const { juniors } = (await res.json()) as { juniors: { name: string }[] };
  return {
    juniors: juniors.map((junior) => junior.name),
    snapshots: rows.snapshots.length,
    reports: rows.reports.length,
  };
}

describe("DELETE /admin/assignments/:managerId/:juniorId", () => {
  it("ends the former manager's access to the junior's data at once, and nobody else's", async () => {
    await addProgress();
    await firm.call("admin", "POST", "/admin/assignments", {
      managerId: firm.ids.otherManager,
      juniorId: firm.ids.junior,
    });
    const everything = { juniors: ["junior"], snapshots: 1, reports: 1 };
    expect(await readableBy("manager")).toEqual(everything);

    const res = await end("admin", firm.ids.manager, firm.ids.junior);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ assigned: false });

    expect(await readableBy("manager")).toEqual({ juniors: [], snapshots: 0, reports: 0 });
    expect(await readableBy("otherManager")).toEqual(everything);
  });

  it("answers the same when there is nothing to end", async () => {
    await end("admin", firm.ids.manager, firm.ids.junior);
    const madeUp = "00000000-0000-4000-8000-000000000000";
    for (const [managerId, juniorId] of [
      [firm.ids.manager, firm.ids.junior],
      [madeUp, firm.ids.junior],
      ["nope", "nope"],
    ] as const) {
      const res = await end("admin", managerId, juniorId);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ assigned: false });
    }
  });

  it("is for admins only", async () => {
    for (const who of ["junior", "manager"] as const) {
      const res = await end(who, firm.ids.manager, firm.ids.junior);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(await isAssigned(firm.ids.manager, firm.ids.junior)).toBe(true);
  });

  it("changes nothing in another organization, and doesn't say so", async () => {
    const res = await end("outsider", firm.ids.manager, firm.ids.junior);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ assigned: false });
    expect(await isAssigned(firm.ids.manager, firm.ids.junior)).toBe(true);
  });
});
