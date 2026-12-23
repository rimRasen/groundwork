/** Emails as work items: drafts, revisions and the first-draft mark (M3.5). */
import type { EmailContent } from "@groundwork/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { startCheck } from "../src/work/work-items.js";
import { createTestFirm, type Who } from "./firm.js";

const firm = createTestFirm("work-items-test");
beforeAll(async () => {
  await firm.setUp();
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
afterAll(() => firm.tearDown());

const email = (body = "Dear Ben,"): EmailContent => ({
  to: { type: "client", client: "TWB", name: "Ben Clarke" },
  subject: "[TWB-FY26] Bank statements",
  body,
  attachments: [],
});
const person = (who: Who) => ({
  user: { id: firm.ids[who], name: who, email: "" },
  organization: { id: firm.organizationId, name: "" },
  role: "junior" as const,
});
const check = (id: string) => startCheck(firm.main.db, person("junior"), id, "check");

type Item = {
  id: string;
  state: string;
  aiAssisted: boolean;
  revision: number;
  content: EmailContent;
};
const create = async (content: unknown = email(), extra = {}) => {
  const res = await firm.call("junior", "POST", "/work-items", {
    type: "email",
    engagement: "TWB-FY26",
    content,
    ...extra,
  });
  return { status: res.status, body: (await res.json()) as Item };
};
const newId = async () => (await create()).body.id;
const read = async (id: string) =>
  (await (await firm.call("junior", "GET", `/work-items/${id}`)).json()) as Item;
const save = (id: string, content: EmailContent, extra = {}) =>
  firm.call("junior", "PUT", `/work-items/${id}`, { content, ...extra });
const revisions = (id: string) =>
  firm.owner.db
    .select({
      number: s.workItemRevisions.number,
      first: s.workItemRevisions.isFirstDraft,
      content: s.workItemRevisions.content,
    })
    .from(s.workItemRevisions)
    .where(eq(s.workItemRevisions.workItemId, id))
    .orderBy(s.workItemRevisions.number);

describe("writing an email", () => {
  it("is saved and read back", async () => {
    const { status, body } = await create();
    expect(status).toBe(201);
    expect(await read(body.id)).toMatchObject({
      type: "email",
      state: "draft",
      engagement: { code: "TWB-FY26", client: "TWB" },
      revision: 1,
      aiAssisted: false,
      content: email(),
    });
    await save(body.id, email("Dear Ben, hello"), { aiAssisted: true });
    const after = await read(body.id);
    expect(after.content.body).toBe("Dear Ben, hello");
    expect(after.aiAssisted).toBe(true);
    expect(after.revision).toBe(1);
  });

  it("lists the junior's own items, last changed first", async () => {
    const first = await newId();
    const second = await newId();
    await save(first, email("changed"));
    const res = await firm.call("junior", "GET", "/work-items");
    const { items } = (await res.json()) as { items: { id: string; title: string }[] };
    expect(items.slice(0, 2).map((item) => item.id)).toEqual([first, second]);
    expect(items[0]?.title).toBe("[TWB-FY26] Bank statements");
  });

  it("names what is wrong", async () => {
    const wrong = await create({ ...email(), subject: 7 });
    expect(wrong).toMatchObject({
      status: 422,
      body: { error: { code: "invalid_input", fields: ["content.subject"] } },
    });
    const noClient = { ...email(), to: { type: "client", client: "XXX", name: "" } };
    expect((await create(noClient)).body).toEqual({
      error: { code: "invalid_input", fields: ["content.to.client"] },
    });
    expect((await create(email(), { engagement: "NOPE" })).body).toEqual({
      error: { code: "invalid_input", fields: ["engagement"] },
    });
  });
});

describe("revisions", () => {
  it("freezes what was checked and marks only the first check as the first draft", async () => {
    const id = await newId();
    await save(id, email("first draft"));
    await check(id);
    await save(id, email("second try"));
    await save(id, email("second try, better"));
    await check(id);
    expect(
      (await revisions(id)).map((r) => [r.number, r.first, (r.content as EmailContent).body]),
    ).toEqual([
      [1, true, "first draft"],
      [2, false, "second try, better"],
    ]);
    expect((await read(id)).state).toBe("checked");
  });

  it("makes no revision when nothing changed", async () => {
    const id = await newId();
    await check(id);
    await save(id, email());
    await check(id);
    expect(await revisions(id)).toHaveLength(1);
  });

  it("marks one first draft when two checks start at once", async () => {
    const id = await newId();
    await Promise.all([check(id), check(id)]);
    expect((await revisions(id)).filter((r) => r.first)).toHaveLength(1);
  });
});

describe("submitting", () => {
  it("runs as a check, then locks the email", async () => {
    const id = await newId();
    expect((await firm.call("junior", "POST", `/work-items/${id}/submit`)).status).toBe(200);
    expect((await read(id)).state).toBe("submitted");
    expect((await revisions(id))[0]?.first).toBe(true);
    for (const res of [
      await save(id, email("too late")),
      await firm.call("junior", "POST", `/work-items/${id}/submit`),
    ]) {
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: { code: "already_submitted" } });
    }
  });
});

describe("an item the retention job closed", () => {
  it("shows as closed, without its text, and can't be changed", async () => {
    const id = await newId();
    await firm.owner.db
      .update(s.workItems)
      .set({ status: "closed", closedAt: new Date() })
      .where(eq(s.workItems.id, id));
    await firm.owner.db
      .update(s.workItemRevisions)
      .set({ content: null })
      .where(eq(s.workItemRevisions.workItemId, id));
    expect(await read(id)).toMatchObject({ state: "closed", content: null });
    const list = await firm.call("junior", "GET", "/work-items");
    const { items } = (await list.json()) as { items: { id: string }[] };
    expect(items.find((item) => item.id === id)).toMatchObject({ state: "closed", title: null });
    const res = await save(id, email("too late"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "work_item_closed" } });
  });
});

describe("privacy", () => {
  it("hides an email from every other junior, manager and admin", async () => {
    const id = await newId();
    const other = await firm.call("otherJunior", "GET", `/work-items/${id}`);
    expect(other.status).toBe(404);
    expect(
      (await firm.call("otherJunior", "PUT", `/work-items/${id}`, { content: email() })).status,
    ).toBe(404);
    for (const who of ["manager", "admin"] as const) {
      expect((await firm.call(who, "GET", `/work-items/${id}`)).status).toBe(403);
      expect((await firm.call(who, "GET", "/work-items")).status).toBe(403);
    }
    expect((await firm.call("junior", "GET", "/work-items/not-an-id")).status).toBe(404);
  });
});
