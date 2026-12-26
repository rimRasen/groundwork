/**
 * Who opened a junior's data, and questions about a number (M7.7): what is logged and what
 * isn't, who reads it, and how long an unanswered question holds a report back (D-030),
 * through the API and by asking the database directly.
 */
import { addMonths, lastFinishedMonth } from "@groundwork/core";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Person } from "../src/auth/auth.js";
import type { Database } from "../src/db/client.js";
import { asPerson, type Transaction } from "../src/db/request.js";
import * as s from "../src/db/schema.js";
import { answerQuestion, askAboutNumber } from "../src/evidence/asking.js";
import { finalizeReport } from "../src/evidence/reports.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("who-looked");
const { db } = firm.owner;
const NOBODY = "00000000-0000-4000-8000-000000000000";
const TO = lastFinishedMonth(new Date());
const FROM = addMonths(TO, -2);
const EARLIER = addMonths(TO, -3);
const PERIOD = { from: FROM, to: TO };
const TODAY = () => new Date().toISOString().slice(0, 10);

let skillId = "";
const added: string[] = [];
async function person(name: string, role: s.Role) {
  const user = { name, email: `${name}@who-looked.test` };
  const [row] = await db.insert(s.users).values(user).returning();
  const userId = row?.id ?? "";
  await db.insert(s.members).values({ organizationId: firm.organizationId, userId, role });
  added.push(userId);
  return userId;
}
const freeze = (juniorId: string) =>
  db.insert(s.skillSnapshots).values(
    [0, 1, 2, 3].map((back) => ({
      ...{ organizationId: firm.organizationId, juniorId, skillId },
      ...{ month: `${addMonths(TO, -back)}-01`, opportunities: 20, problems: 4 },
      trend: "no_clear_change" as const,
    })),
  );

beforeAll(async () => {
  await firm.setUp();
  const { organizationId } = firm;
  const skill = { organizationId, key: "comm.tone", area: "Area", name: "Tone", description: "" };
  skillId = (await db.insert(s.skills).values(skill).returning())[0]?.id ?? "";
  await freeze(firm.ids.junior);
});
afterAll(async () => {
  await db.delete(s.users).where(inArray(s.users.id, added));
  await firm.tearDown();
});
beforeEach(async () => {
  for (const table of [s.viewLog, s.numberQuestions, s.readinessReports]) {
    await db.delete(table).where(eq(table.organizationId, firm.organizationId));
  }
});

const json = async <T>(res: Response, status = 200) => {
  expect(res.status).toBe(status);
  return (await res.json()) as T;
};
const refused = async (res: Response, status: number, code: string, details = {}) =>
  expect(await json(res, status)).toEqual({ error: { code, ...details } });
const get = (who: Who, path: string) => firm.call(who, "GET", path);
const page = (id = firm.ids.junior) => `/team/juniors/${id}`;

type Views = { views: { viewer: { name: string } | null; day: string }[]; next: string | null };
const views = async (query = "", who: Who = "junior") =>
  json<Views>(await get(who, `/me/views${query}`));
const logged = () =>
  db.select().from(s.viewLog).where(eq(s.viewLog.organizationId, firm.organizationId));

const draft = async (period = PERIOD, juniorId = firm.ids.junior) =>
  (
    await json<{ id: string }>(
      await firm.call("manager", "POST", `${page(juniorId)}/reports`, period),
      201,
    )
  ).id;
const share = async (id: string) =>
  json(await firm.call("manager", "POST", `/reports/${id}/share`));
const comment = async (id: string) =>
  json(
    await firm.call("junior", "PUT", `/reports/${id}/comments`, {
      comments: [{ section: "skills", text: "Fine." }],
    }),
  );
const finalize = (id: string, who: Who = "manager") =>
  firm.call(who, "POST", `/reports/${id}/finalize`);
/**
 * Nothing but a question can stand in the way of this one: the 7 days are over. The junior
 * hasn't said that they are done, because later questions wouldn't count then.
 */
async function commented(period = PERIOD) {
  const id = await draft(period);
  await share(id);
  await comment(id);
  await db
    .update(s.readinessReports)
    .set({ sharedAt: sql`now() - interval '8 days'` })
    .where(eq(s.readinessReports.id, id));
  return id;
}
const done = async (id: string, isDone = true) =>
  json(await firm.call("junior", "PUT", `/reports/${id}/done`, { done: isDone }));

const TEXT = "Two of these four were about a client's own template.";
const ask = (over: object = {}, who: Who = "junior") =>
  firm.call(who, "POST", "/me/number-questions", {
    ...{ skill: "comm.tone", month: TO, text: TEXT, ...over },
  });
const asked = async (over: object = {}) => (await json<{ id: string }>(await ask(over), 201)).id;
const reply = (id: string, text = "I agree, I had not seen that.", who: Who = "manager") =>
  firm.call(who, "PUT", `/number-questions/${id}/answer`, { text });

type Question = {
  id: string;
  from: string;
  to: string;
  text: string;
  answer: { text: string; by: { name: string } | null } | null;
  /** On a report only. */
  askedOn?: string;
  holdsUntil?: string | null;
};
const questionsOn = async (path: string, who: Who = "junior") =>
  (await json<{ questions: Question[] }>(await get(who, path))).questions;
const idsOn = async (path: string, who?: Who) => (await questionsOn(path, who)).map((q) => q.id);

const roles = { junior: "junior", otherJunior: "junior", admin: "admin" } as Record<string, s.Role>;
const personOf = (who: Who): Person => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role: roles[who] ?? "manager",
});
/** Undefined when it worked, or the database's message. */
async function directly(who: Who, fn: (tx: Transaction) => Promise<unknown>) {
  try {
    await asPerson(firm.main.db, personOf(who), fn);
  } catch (error) {
    return (error as { cause: Error }).cause.message;
  }
  return undefined;
}
/** The second starts while the first is done but not stored. Its answer, or its error's code. */
type Step = (on: Database) => Promise<unknown>;
async function atOnce(first?: Step, second?: Step) {
  let other: Promise<unknown> | undefined;
  await firm.main.db.transaction(async (tx) => {
    await first?.(tx as unknown as Database);
    other = second?.(firm.main.db).catch((error: { code: string }) => error.code);
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  return other;
}
const both = (manager: Who) => ({ managerId: firm.ids[manager], juniorId: firm.ids.junior });
const assign = (manager: Who) => firm.call("admin", "POST", "/admin/assignments", both(manager));
const unassign = (manager: Who) => {
  const { managerId, juniorId } = both(manager);
  return firm.call("admin", "DELETE", `/admin/assignments/${managerId}/${juniorId}`);
};

// --- The view log ---------------------------------------------------------------------------

describe("opening a junior's page", () => {
  it("adds one entry, which the junior can see", async () => {
    expect(await views()).toEqual({ views: [], next: null });
    await json(await get("manager", page()));
    expect(await logged()).toMatchObject([
      { juniorId: firm.ids.junior, viewerId: firm.ids.manager, viewed: "junior_page" },
    ]);
    expect(await views()).toEqual({
      views: [{ viewer: { id: firm.ids.manager, name: "manager" }, day: TODAY() }],
      next: null,
    });
  });

  it("is logged every time, and shown once for each manager and day", async () => {
    await assign("otherManager");
    try {
      for (const who of ["manager", "manager", "otherManager"] as const) {
        await json(await get(who, page()));
      }
      await json(await get("manager", `${page()}?month=${FROM}`));
    } finally {
      await unassign("otherManager");
    }
    expect(await logged()).toHaveLength(4);
    const { views: seen } = await views();
    expect(seen.map((one) => one.viewer?.name)).toEqual(["manager", "otherManager"]);
  });

  it("isn't logged when nothing was shown", async () => {
    await refused(await get("otherManager", page()), 404, "junior_not_found");
    await refused(await get("manager", page(firm.ids.otherJunior)), 404, "junior_not_found");
    await json(await get("manager", `${page()}?month=${addMonths(TO, 1)}`), 422);
    await refused(await get("admin", page()), 403, "forbidden");
    expect(await logged()).toEqual([]);
  });

  it("isn't what the team page, the list of reports or a new report do", async () => {
    for (const path of ["/team/juniors", "/team/overview", "/reports"]) {
      await json(await get("manager", path));
    }
    expect(await json(await get("manager", `${page()}/months`))).toEqual({
      months: [TO, addMonths(TO, -1), FROM, EARLIER],
      hasChecks: true,
    });
    await draft();
    await json(await get("junior", "/me/manager-view"));
    expect(await logged()).toEqual([]);
  });

  it("fails loudly when it can't be logged, instead of going unseen", async () => {
    await db.execute(sql`alter table view_log add constraint refuse_all check (false) not valid`);
    try {
      expect((await get("manager", page())).status).toBe(500);
      expect((await get("junior", "/me/manager-view")).status).toBe(200);
    } finally {
      await db.execute(sql`alter table view_log drop constraint refuse_all`);
    }
  });
});

describe("the months for a new report", () => {
  it("are for the junior's own managers, and say when no check has counted", async () => {
    for (const id of [firm.ids.otherJunior, NOBODY, "nope"]) {
      await refused(await get("manager", `${page(id)}/months`), 404, "junior_not_found");
    }
    await refused(await get("otherManager", `${page()}/months`), 404, "junior_not_found");
    await refused(await get("junior", `${page()}/months`), 403, "forbidden");
    const { junior } = firm.ids;
    const counts = (opportunities: number, problems: number) =>
      db
        .update(s.skillSnapshots)
        .set({ opportunities, problems })
        .where(eq(s.skillSnapshots.juniorId, junior));
    await counts(0, 0);
    try {
      expect(await json(await get("manager", `${page()}/months`))).toMatchObject({
        hasChecks: false,
      });
    } finally {
      await counts(20, 4);
    }
  });
});

describe("opening a report", () => {
  it("is logged with the report, for the manager only", async () => {
    const id = await draft();
    await share(id);
    await json(await get("junior", `/reports/${id}`));
    expect(await logged()).toEqual([]);
    await json(await get("manager", `/reports/${id}`));
    expect(await logged()).toMatchObject([{ viewed: "report", reportId: id }]);
    expect((await views(`?report=${id}`)).views).toHaveLength(1);
    // The page and each report have their own list.
    expect((await views()).views).toEqual([]);
    const other = await draft({ from: TO, to: TO });
    await share(other);
    expect((await views(`?report=${other}`)).views).toEqual([]);
  });

  it("as a draft is told once the junior may know about the draft", async () => {
    const id = await draft();
    await json(await get("manager", `/reports/${id}`));
    await refused(await get("junior", `/me/views?report=${id}`), 404, "report_not_found");
    let seen = 0;
    await directly("junior", async (tx) => {
      seen = (await tx.select().from(s.viewLog)).length;
    });
    expect(seen).toBe(0);
    await share(id);
    expect((await views(`?report=${id}`)).views).toHaveLength(1);
  });
});

describe("the list of who opened it", () => {
  it("is only about the junior who asks", async () => {
    await json(await get("manager", page()));
    expect((await views("", "otherJunior")).views).toEqual([]);
    for (const who of ["manager", "admin", "outsider"] as const) {
      await refused(await get(who, "/me/views"), 403, "forbidden");
    }
    for (const id of [NOBODY, "nope"]) {
      await refused(await get("junior", `/me/views?report=${id}`), 404, "report_not_found");
    }
    await json(await get("junior", "/me/views?before=yesterday"), 422);
  });

  it("comes in parts of ten days, newest first", async () => {
    const at = (back: number) => new Date(Date.UTC(2026, 5, 20 - back, 12));
    const entry = { organizationId: firm.organizationId, juniorId: firm.ids.junior };
    await db.insert(s.viewLog).values(
      Array.from({ length: 12 }, (_, i) => ({
        ...entry,
        ...{ viewerId: firm.ids.manager, viewed: "junior_page" as const, viewedAt: at(i) },
      })),
    );
    const first = await views();
    expect(first.views.map((one) => one.day)).toEqual(
      Array.from({ length: 10 }, (_, i) => at(i).toISOString().slice(0, 10)),
    );
    expect(first.next).toBe("2026-06-11");
    const rest = await views(`?before=${first.next}`);
    expect(rest.views.map((one) => one.day)).toEqual(["2026-06-10", "2026-06-09"]);
    expect(rest.next).toBeNull();
  });
});

describe("the log in the database", () => {
  const entry = () => ({
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior },
    ...{ viewerId: firm.ids.manager, viewed: "junior_page" as const },
  });

  it("can't be changed or deleted by the app's role, whoever asks", async () => {
    await json(await get("manager", page()));
    for (const who of ["manager", "junior", "admin"] as const) {
      for (const change of [
        sql`update view_log set viewed_at = now()`,
        sql`delete from view_log`,
        sql`truncate view_log`,
      ]) {
        expect(await directly(who, (tx) => tx.execute(change))).toMatch(/permission denied/);
      }
    }
    expect(await logged()).toHaveLength(1);
  });

  it("takes only a true entry", async () => {
    const add = (who: Who, over: object) =>
      directly(who, (tx) => tx.insert(s.viewLog).values({ ...entry(), ...over }));
    const id = await draft();
    const wrong: [Who, object][] = [
      ["manager", { viewerId: firm.ids.otherManager }],
      ["manager", { juniorId: firm.ids.otherJunior }],
      ["manager", { viewedAt: new Date(0) }],
      ["manager", { viewed: "report" }],
      ["manager", { reportId: id }],
      ["manager", { viewed: "report", reportId: NOBODY }],
      ["otherManager", { viewerId: firm.ids.otherManager }],
      ["junior", { viewerId: firm.ids.junior }],
    ];
    for (const [who, over] of wrong) {
      expect(await add(who, over), JSON.stringify(over)).toMatch(/row-level security/);
    }
    expect(await add("manager", {})).toBeUndefined();
    expect(await add("manager", { viewed: "report", reportId: id })).toBeUndefined();
  });

  it("is read by the junior alone, not even by the manager who is in it", async () => {
    await json(await get("manager", page()));
    const seen: Record<string, number> = {};
    for (const who of ["junior", "otherJunior", "manager", "otherManager", "admin"] as const) {
      await directly(who, async (tx) => {
        seen[who] = (await tx.select().from(s.viewLog)).length;
      });
    }
    expect(seen).toEqual({ junior: 1, otherJunior: 0, manager: 0, otherManager: 0, admin: 0 });
  });
});

// --- Questions about a number ---------------------------------------------------------------

describe("a question about a number", () => {
  it("is read by both, before and after the answer", async () => {
    const id = await asked();
    const question = {
      ...{ id, skill: { id: "comm.tone", area: "Area", name: "Tone" } },
      ...{ from: TO, to: TO, text: TEXT, answer: null },
    };
    expect(await questionsOn("/me/manager-view")).toEqual([question]);
    expect(await questionsOn(page(), "manager")).toEqual([question]);
    expect(await json(await reply(id))).toEqual({ answered: true });
    const answer = {
      text: "I agree, I had not seen that.",
      by: { id: firm.ids.manager, name: "manager" },
    };
    expect(await questionsOn("/me/manager-view")).toEqual([{ ...question, answer }]);
    expect(await questionsOn(page(), "manager")).toEqual([{ ...question, answer }]);
  });

  it("is on every month until it is answered, and then with its own", async () => {
    const id = await asked({ month: FROM });
    const [there, elsewhere] = [`/me/manager-view?month=${FROM}`, "/me/manager-view"];
    expect([await idsOn(there), await idsOn(elsewhere)]).toEqual([[id], [id]]);
    await json(await reply(id));
    expect([await idsOn(there), await idsOn(elsewhere)]).toEqual([[id], []]);
  });

  it("about a report is about its months", async () => {
    const report = await draft();
    await share(report);
    const id = await asked({ month: undefined, reportId: report });
    expect(await questionsOn(`/reports/${report}`)).toMatchObject([{ id, ...PERIOD }]);
    expect(await questionsOn(`/reports/${report}`, "manager")).toMatchObject([{ id }]);
  });

  it("is refused when there is no such number, or it isn't one question", async () => {
    const wrong: [object, string[]][] = [
      [{ month: addMonths(TO, 1) }, ["month"]],
      [{ month: "2020-01" }, ["month"]],
      [{ skill: "wp.none" }, ["skill"]],
      [{ text: "  " }, ["text"]],
      [{ text: "x".repeat(1_001) }, ["text"]],
      [{ text: "a\u0000b" }, ["text"]],
      [{ month: undefined }, ["month"]],
      [{ reportId: NOBODY }, ["month"]],
    ];
    for (const [over, fields] of wrong) {
      await refused(await ask(over), 422, "invalid_input", { fields });
    }
    const hidden = await draft();
    for (const reportId of [hidden, NOBODY, "nope"]) {
      const res = await ask({ month: undefined, reportId });
      await refused(res, 404, "report_not_found");
    }
    for (const who of ["manager", "admin"] as const) {
      await refused(await ask({}, who), 403, "forbidden");
    }
  });

  it("is asked once when the button is pressed several times, and again after an answer", async () => {
    const all = await Promise.all([ask(), ask(), ask()]);
    expect(all.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    await refused(await ask(), 409, "already_asked");
    await json(await reply((await idsOn("/me/manager-view"))[0] ?? ""));
    await asked();
  });

  it("is answered once, by a manager of the junior", async () => {
    const id = await asked();
    await refused(await reply(id, "x", "otherManager"), 404, "question_not_found");
    await refused(await reply(id, "x", "junior"), 403, "forbidden");
    for (const other of [NOBODY, "nope"]) {
      await refused(await reply(other), 404, "question_not_found");
    }
    await json(await reply(id, "  "), 422);
    await assign("otherManager");
    try {
      const replies = await Promise.all([reply(id, "One"), reply(id, "Two", "otherManager")]);
      expect(replies.map((res) => res.status).sort()).toEqual([200, 409]);
      // Both managers and the junior read the same.
      const seen = await questionsOn("/me/manager-view");
      expect(await questionsOn(page(), "otherManager")).toEqual(seen);
      await refused(await reply(id, "Three", "otherManager"), 409, "already_answered");
      expect(await questionsOn("/me/manager-view")).toEqual(seen);
    } finally {
      await unassign("otherManager");
    }
  });
});

describe("a report with an unanswered question", () => {
  it("can't be made final until a manager has answered", async () => {
    const report = await commented();
    const id = await asked({ month: undefined, reportId: report });
    await refused(await finalize(report), 409, "unanswered_question");
    await json(await reply(id));
    await json(await finalize(report));
  });

  it.each([
    ["one of its months, asked before it existed", { month: FROM }, 409],
    ["a month that it doesn't cover", { month: EARLIER }, 200],
  ])("counts a question about %s", async (_name, over, status) => {
    await asked(over);
    const report = await commented();
    expect((await finalize(report)).status).toBe(status);
  });

  it("waits for any of the junior's managers", async () => {
    const report = await commented();
    const id = await asked();
    await assign("otherManager");
    try {
      await refused(await finalize(report, "otherManager"), 409, "unanswered_question");
      await json(await reply(id, "Yes.", "otherManager"));
      await json(await finalize(report));
    } finally {
      await unassign("otherManager");
    }
  });

  it("isn't saved by 7 days without a comment", async () => {
    const report = await draft();
    await share(report);
    await db.update(s.readinessReports).set({ sharedAt: sql`now() - interval '8 days'` });
    const id = await asked();
    await refused(await finalize(report), 409, "unanswered_question");
    await json(await reply(id));
    await json(await finalize(report));
  });

  it("is refused by the database too", async () => {
    const report = await commented();
    const id = await asked({ month: FROM });
    const content = { skills: [], strengths: [], needsSupport: [], questions: [] };
    const final = () =>
      directly("manager", (tx) =>
        tx
          .update(s.readinessReports)
          .set({ state: "final", content })
          .where(eq(s.readinessReports.id, report)),
      );
    expect(await final()).toMatch(/question .* not been answered/);
    await json(await reply(id));
    expect(await final()).toBeUndefined();
  });

  it.each(["the question first", "the report first"])(
    "at the same moment, %s: never final without the answer",
    async (order) => {
      const report = await commented();
      const steps = [
        (on: Database) =>
          askAboutNumber(on, personOf("junior"), {
            ...{ skill: "comm.tone", reportId: report, text: TEXT },
          }),
        (on: Database) => finalizeReport(on, personOf("manager"), report),
      ];
      const isQuestionFirst = order === "the question first";
      const [first, second] = isQuestionFirst ? steps : steps.reverse();
      expect(await atOnce(first, second)).toBe(
        isQuestionFirst ? "unanswered_question" : "report_final",
      );
      expect(await questionsOn(`/reports/${report}`)).toHaveLength(isQuestionFirst ? 1 : 0);
    },
  );

  it("waits in the database for a question that is being asked", async () => {
    const report = await commented();
    const content = { skills: [], strengths: [], needsSupport: [], questions: [] };
    let other: Promise<unknown> | undefined;
    await firm.main.db.transaction(async (tx) => {
      await askAboutNumber(tx as unknown as Database, personOf("junior"), {
        ...{ skill: "comm.tone", reportId: report, text: TEXT },
      });
      other = directly("manager", (inner) =>
        inner
          .update(s.readinessReports)
          .set({ state: "final", content })
          .where(eq(s.readinessReports.id, report)),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await other).toMatch(/question .* not been answered/);
  });
});

/** As if it had been asked then. */
const askedAt = (id: string, moment: Date | string) =>
  db
    .update(s.numberQuestions)
    .set({ createdAt: moment instanceof Date ? moment : sql`now() - ${moment}::interval` })
    .where(eq(s.numberQuestions.id, id));
const DAY = 24 * 60 * 60 * 1000;
/** Counted day by day, to compare with the database's arithmetic. */
function endOfTenWorkingDays(asked: Date) {
  const day = new Date(asked.toISOString().slice(0, 10));
  for (let left = 10; left > 0; ) {
    day.setTime(day.getTime() + DAY);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) left--;
  }
  return new Date(day.getTime() + DAY);
}
/** Midnight, so that no test runs at the end of the ten days. */
const longAgo = (days: number) => new Date(Date.parse(TODAY()) - days * DAY);

describe("ten working days (D-030)", () => {
  it("are Monday to Friday, in UTC, up to the end of the tenth", async () => {
    // Two weeks from the last days of a year, at both ends of the day.
    const moments = Array.from({ length: 14 }, (_, i) => Date.UTC(2026, 11, 21 + i)).flatMap(
      (day) => [new Date(day), new Date(day + DAY - 1)],
    );
    for (const zone of ["UTC", "Pacific/Auckland", "America/Los_Angeles"]) {
      await db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('TimeZone', ${zone}, true)`);
        for (const asked of moments) {
          const [row] = await tx.execute<{ at: string }>(
            sql`select extract(epoch from
              app_question_holds_until(${asked.toISOString()}::timestamptz))::text as at`,
          );
          expect(new Date(Number(row?.at) * 1000), `${asked.toISOString()} ${zone}`).toEqual(
            endOfTenWorkingDays(asked),
          );
        }
      });
    }
    // Asked on Thursday 24 December: up to and with Thursday 7 January. On a Saturday or a
    // Sunday: from Monday on.
    const until = (day: string) => endOfTenWorkingDays(new Date(day)).toISOString().slice(0, 10);
    expect(until("2026-12-24")).toBe("2027-01-08");
    expect([until("2026-12-26"), until("2026-12-27")]).toEqual(["2027-01-09", "2027-01-09"]);
  });

  it("hold a report back, and then it says that nobody answered", async () => {
    const report = await commented();
    const id = await asked({ month: undefined, reportId: report });
    await askedAt(id, longAgo(11));
    // Eleven days have at most nine working days.
    await refused(await finalize(report), 409, "unanswered_question");
    const [held] = await questionsOn(`/reports/${report}`);
    expect(held).toMatchObject({
      askedOn: longAgo(11).toISOString().slice(0, 10),
      holdsUntil: endOfTenWorkingDays(longAgo(11)).toISOString(),
    });
    await askedAt(id, longAgo(15));
    await json(await finalize(report));
    const before = await (await get("junior", `/reports/${report}`)).text();
    expect(await (await get("manager", `/reports/${report}`)).text()).toBe(before);
    expect(await questionsOn(`/reports/${report}`)).toMatchObject([
      {
        ...{ id, text: TEXT, answer: null, holdsUntil: null },
        askedOn: longAgo(15).toISOString().slice(0, 10),
      },
    ]);
    // It can still be answered, where both read it. The final report stays as it was.
    await json(await reply(id));
    expect((await questionsOn("/me/manager-view"))[0]?.answer).toMatchObject({
      by: { name: "manager" },
    });
    expect(await (await get("junior", `/reports/${report}`)).text()).toBe(before);
  });

  it("aren't started again by a new report about the same months", async () => {
    const id = await asked();
    await askedAt(id, longAgo(15));
    const report = await commented();
    await json(await finalize(report));
    expect(await questionsOn(`/reports/${report}`)).toMatchObject([{ id, answer: null }]);
  });

  it("count for each question by itself", async () => {
    const report = await commented();
    await askedAt(await asked(), longAgo(15));
    const later = await asked({ month: FROM });
    await refused(await finalize(report), 409, "unanswered_question");
    await json(await reply(later));
    await json(await finalize(report));
    const answers = (await questionsOn(`/reports/${report}`)).map((one) => one.answer?.text);
    expect(answers).toEqual([undefined, "I agree, I had not seen that."]);
  });

  it("are the same in the database, which also wants the question in the report", async () => {
    const report = await commented();
    const id = await asked();
    const final = (over: object) =>
      directly("manager", (tx) =>
        tx
          .update(s.readinessReports)
          .set({
            state: "final",
            content: { skills: [], strengths: [], needsSupport: [], ...over },
          })
          .where(eq(s.readinessReports.id, report)),
      );
    const whole = { questions: [id], unanswered: [id] };
    await askedAt(id, longAgo(11));
    expect(await final(whole)).toMatch(/question .* not been answered/);
    await askedAt(id, longAgo(15));
    for (const over of [
      ...[{}, { questions: [id] }, { unanswered: [id] }, { questions: [id], unanswered: [] }],
      ...[
        { questions: [id], unanswered: id },
        { questions: [id], unanswered: [id, NOBODY] },
      ],
    ]) {
      expect(await final(over), JSON.stringify(over)).toMatch(/name its unanswered questions/);
    }
    expect(await final(whole)).toBeUndefined();
  });

  it.each(["the answer first", "the report first"])(
    "at the same moment as an answer, %s: the report says what was so",
    async (order) => {
      const report = await commented();
      const id = await asked();
      await askedAt(id, longAgo(15));
      const steps = [
        (on: Database) => answerQuestion(on, personOf("manager"), id, { text: "Yes." }),
        (on: Database) => finalizeReport(on, personOf("manager"), report),
      ];
      const isAnswerFirst = order === "the answer first";
      const [first, second] = isAnswerFirst ? steps : steps.reverse();
      expect(await atOnce(first, second)).toEqual(
        isAnswerFirst ? { state: "final" } : { answered: true },
      );
      const [question] = await questionsOn(`/reports/${report}`);
      expect(question?.answer?.text).toBe(isAnswerFirst ? "Yes." : undefined);
    },
  );
});

describe("a question and “I'm done” (D-030)", () => {
  it("asked before it still holds the report back", async () => {
    const report = await commented();
    const id = await asked();
    await done(report);
    await refused(await finalize(report), 409, "unanswered_question");
    await json(await reply(id));
    await json(await finalize(report));
  });

  it("asked after it doesn't, but is in the report", async () => {
    const report = await commented();
    await done(report);
    const id = await asked({ month: undefined, reportId: report });
    expect(await questionsOn(`/reports/${report}`, "manager")).toMatchObject([
      { id, askedOn: TODAY(), holdsUntil: null },
    ]);
    await json(await finalize(report));
    expect(await questionsOn(`/reports/${report}`)).toMatchObject([{ id, answer: null }]);
  });

  it("holds it back again when the junior takes it back", async () => {
    const report = await commented();
    await done(report);
    await asked();
    await done(report, false);
    expect((await questionsOn(`/reports/${report}`))[0]?.holdsUntil).not.toBeNull();
    await refused(await finalize(report), 409, "unanswered_question");
  });

  it("is about that report only: another one is still held back", async () => {
    const report = await commented();
    await done(report);
    await asked();
    await refused(await finalize(await commented()), 409, "unanswered_question");
    await json(await finalize(report));
  });
});

describe("a final report", () => {
  it("keeps its questions, takes no new one, and isn't changed by a later one", async () => {
    const report = await commented();
    const id = await asked({ month: undefined, reportId: report });
    await json(await reply(id));
    await json(await finalize(report));
    const before = await (await get("junior", `/reports/${report}`)).text();
    await refused(await ask({ month: undefined, reportId: report }), 409, "report_final");
    // The month's own number can still be asked about: it blocks the next report, not this one.
    const later = await asked();
    expect(await (await get("junior", `/reports/${report}`)).text()).toBe(before);
    expect(await idsOn(`/reports/${report}`, "manager")).toEqual([id]);
    expect(await idsOn("/me/manager-view")).toEqual([id, later]);
    const next = await commented();
    await refused(await finalize(next), 409, "unanswered_question");
  });

  it("from before there were questions has none", async () => {
    const report = await commented();
    await json(await finalize(report));
    const [row] = await db
      .select()
      .from(s.readinessReports)
      .where(eq(s.readinessReports.id, report));
    const { questions: _, ...content } = (row?.content ?? {}) as { questions?: unknown };
    delete (content as { unanswered?: unknown }).unanswered;
    const { id: _id, ...rest } = row as typeof s.readinessReports.$inferSelect;
    const [old] = await db
      .insert(s.readinessReports)
      .values({ ...rest, content })
      .returning();
    expect(await questionsOn(`/reports/${old?.id}`)).toEqual([]);
  });
});

describe("questions in the database", () => {
  const month = `${TO}-01`;
  const question = () => ({
    ...{ organizationId: firm.organizationId, juniorId: firm.ids.junior, skillId },
    ...{ periodStart: month, periodEnd: month, text: TEXT },
  });

  it("are asked by the junior, without an answer", async () => {
    const add = (who: Who, over: object) =>
      directly(who, (tx) => tx.insert(s.numberQuestions).values({ ...question(), ...over }));
    const answered = { answer: "x", answeredAt: sql`now()` };
    const wrong: [Who, object][] = [
      ["junior", answered],
      ["junior", { ...answered, answeredBy: firm.ids.manager }],
      ["junior", { answeredBy: firm.ids.manager }],
      ["junior", { createdAt: new Date(0) }],
      ["junior", { juniorId: firm.ids.otherJunior }],
      ["otherJunior", {}],
      ["manager", {}],
      ["admin", {}],
    ];
    for (const [who, over] of wrong) {
      expect(await add(who, over), who + JSON.stringify(over)).toMatch(/row-level security/);
    }
    expect(await add("junior", {})).toBeUndefined();
  });

  it("can't be deleted or reworded by anyone, and an answer stays", async () => {
    const id = await asked();
    const stored = async () => (await db.select().from(s.numberQuestions))[0];
    const before = await stored();
    for (const who of ["junior", "manager", "admin"] as const) {
      for (const change of [
        sql`delete from number_questions`,
        sql`truncate number_questions`,
        sql`update number_questions set text = 'x'`,
        sql`update number_questions set period_end = period_start, answer = 'x'`,
      ]) {
        expect(await directly(who, (tx) => tx.execute(change))).toMatch(/permission denied/);
      }
    }
    const answer = (who: Who, over: object = {}) =>
      directly(who, async (tx) => {
        const values = {
          ...{ answer: "Yes.", answeredBy: firm.ids[who], answeredAt: sql`now()`, ...over },
        };
        const rows = await tx.update(s.numberQuestions).set(values).returning();
        if (rows.length === 0) throw { cause: new Error("nothing") };
      });
    for (const who of ["junior", "otherManager", "admin"] as const) {
      expect(await answer(who), who).toBe("nothing");
    }
    for (const over of [
      ...[{ answeredBy: firm.ids.otherManager }, { answeredBy: null }],
      ...[{ answeredAt: new Date(0) }, { answer: null, answeredAt: null, answeredBy: null }],
    ]) {
      expect(await answer("manager", over), JSON.stringify(over)).toMatch(/row-level security/);
    }
    expect(await answer("manager", { answer: " " })).toMatch(/check constraint/);
    expect(await stored()).toEqual(before);
    expect(await answer("manager")).toBeUndefined();
    expect(await answer("manager", { answer: "No." })).toBe("nothing");
    expect((await questionsOn("/me/manager-view"))[0]).toMatchObject({
      ...{ id, text: TEXT, answer: { text: "Yes." } },
    });
  });

  it("the lock for asking is about the one who asks", async () => {
    const lock = (organizationId: string) =>
      asPerson(
        firm.main.db,
        { ...personOf("junior"), organization: { id: organizationId, name: "" } },
        async (tx) => {
          const [row] = await tx.execute<{ yes: boolean }>(sql`select app_lock_me() as yes`);
          return row?.yes;
        },
      );
    expect(await lock(firm.organizationId)).toBe(true);
    expect(await lock(NOBODY)).toBe(false);
  });
});

// --- What waits for a person ----------------------------------------------------------------

describe("what waits, on the page a person opens first", () => {
  type Waiting = { waiting: { kind: string; count: number }[] };
  const waiting = async (who: Who) => (await json<Waiting>(await get(who, "/me/waiting"))).waiting;
  const JUNIOR = () => ({ id: firm.ids.junior, name: "junior" });

  it("is nothing at first, and not for admins", async () => {
    for (const who of ["junior", "otherJunior", "manager", "otherManager"] as const) {
      expect(await waiting(who)).toEqual([]);
    }
    await refused(await get("admin", "/me/waiting"), 403, "forbidden");
  });

  it("tells the managers about a question until one has answered, without its words", async () => {
    await asked({ month: FROM });
    const second = await asked();
    // Exactly these fields: no text, no skill and no number.
    expect(await waiting("manager")).toEqual([
      { kind: "question", count: 2, junior: JUNIOR(), month: FROM },
    ]);
    expect(await waiting("otherManager")).toEqual([]);
    expect(await waiting("junior")).toEqual([]);
    const [first] = await idsOn(`/me/manager-view?month=${FROM}`);
    await json(await reply(first ?? ""));
    expect(await waiting("manager")).toEqual([
      { kind: "question", count: 1, junior: JUNIOR(), month: TO },
    ]);
    await json(await reply(second));
    expect(await waiting("manager")).toEqual([]);
  });

  it("tells the junior about an answer, for a week", async () => {
    const id = await asked({ month: FROM });
    await json(await reply(id));
    expect(await waiting("junior")).toEqual([{ kind: "question_answered", count: 1, month: FROM }]);
    expect(await waiting("otherJunior")).toEqual([]);
    await db
      .update(s.numberQuestions)
      .set({ answeredAt: sql`now() - interval '7 days 1 minute'` })
      .where(eq(s.numberQuestions.id, id));
    expect(await waiting("junior")).toEqual([]);
  });

  it("tells the junior about a shared report until they are done, never about a draft", async () => {
    const reportId = await draft();
    expect(await waiting("junior")).toEqual([]);
    expect(await waiting("manager")).toEqual([]);
    await share(reportId);
    const line = { kind: "report_shared", count: 1, reportId };
    expect(await waiting("junior")).toEqual([line]);
    await comment(reportId);
    expect(await waiting("junior")).toEqual([line]);
    await done(reportId);
    expect(await waiting("junior")).toEqual([]);
    await done(reportId, false);
    expect(await waiting("junior")).toEqual([line]);
  });

  /** The line and the step have the same rule, written twice. */
  it("tells the managers about a report exactly when they can make it final", async () => {
    const canBeFinal = async (id: string, expected: boolean) => {
      const line = { kind: "report_ready", count: 1, junior: JUNIOR(), reportId: id };
      const found = (await waiting("manager")).filter((one) => one.kind === "report_ready");
      expect(found).toEqual(expected ? [line] : []);
      expect((await finalize(id)).status).toBe(expected ? 200 : 409);
      expect((await waiting("manager")).filter((one) => one.kind === "report_ready")).toEqual([]);
    };
    const start = async () => {
      await db.delete(s.readinessReports);
      await db.delete(s.numberQuestions);
      return commented();
    };
    const setAsked = (interval: string) =>
      db.update(s.numberQuestions).set({ createdAt: sql.raw(`now() - interval '${interval}'`) });

    // 7 days are over; only shared; done.
    await canBeFinal(await start(), true);
    const fresh = await draft();
    await share(fresh);
    await canBeFinal(fresh, false);
    await done(fresh);
    await canBeFinal(fresh, true);
    // A question about one of its months; about another; too old to hold it; answered.
    const held = await start();
    const question = await asked({ month: FROM });
    await canBeFinal(held, false);
    await json(await reply(question));
    await canBeFinal(held, true);
    const other = await start();
    await asked({ month: EARLIER });
    await canBeFinal(other, true);
    const old = await start();
    await asked();
    await setAsked("20 days");
    await canBeFinal(old, true);
    // Asked after they were done.
    const late = await start();
    await done(late);
    await asked();
    await canBeFinal(late, true);
  });

  it("isn't a look at anybody's page", async () => {
    await commented();
    await asked();
    await waiting("manager");
    expect(await logged()).toEqual([]);
    expect((await views()).views).toEqual([]);
  });
});

// --- Deleted accounts -----------------------------------------------------------------------

describe("a deleted account", () => {
  it("of a manager leaves the entry and the answer, without their name", async () => {
    const managerId = await person("leaver", "manager");
    const { organizationId } = firm;
    const juniorId = firm.ids.junior;
    const entry = { organizationId, juniorId, viewerId: managerId };
    await db.insert(s.viewLog).values({ ...entry, viewed: "junior_page" });
    const id = await asked();
    await db
      .update(s.numberQuestions)
      .set({ answer: "Yes.", answeredBy: managerId, answeredAt: new Date() });
    await json(await firm.call("admin", "DELETE", `/admin/users/${managerId}`));
    expect((await views()).views).toEqual([{ viewer: null, day: TODAY() }]);
    expect(await questionsOn("/me/manager-view")).toMatchObject([
      { id, answer: { text: "Yes.", by: null } },
    ]);
  });

  it("of the junior takes the log and the questions with it", async () => {
    const juniorId = await person("goner", "junior");
    const { organizationId } = firm;
    await db.insert(s.viewLog).values({
      ...{ organizationId, juniorId, viewerId: firm.ids.manager, viewed: "junior_page" },
    });
    await db.insert(s.numberQuestions).values({
      ...{ organizationId, juniorId, skillId, text: TEXT },
      ...{ periodStart: `${TO}-01`, periodEnd: `${TO}-01` },
    });
    await json(await firm.call("admin", "DELETE", `/admin/users/${juniorId}`));
    expect(await logged()).toEqual([]);
    expect(await db.select().from(s.numberQuestions)).toEqual([]);
  });
});
