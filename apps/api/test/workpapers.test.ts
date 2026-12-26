/** Workpapers as work items: uploading, uploading again, and what is refused (M3.6). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePlaybookYaml, type WorkpaperContent } from "@groundwork/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { workItemRevisions } from "../src/db/schema.js";
import { loadRegister } from "../src/firm/register.js";
import { labelledDir } from "../src/labelled/format.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { isSameReference, replaceWorkpaper, startCheck } from "../src/work/work-items.js";
import { createTestFirm, type Who } from "./firm.js";

// Reading a sheet starts a process of its own, which takes long on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const firm = createTestFirm("workpapers-test");
beforeAll(async () => {
  await firm.setUp();
  await loadRegister(firm.owner.db, firm.organizationId, {
    clients: [{ code: "TWB", name: "Tidewater Bakeries Ltd" }],
    engagements: [{ client: "TWB", code: "TWB-FY26", period_end: "2026-12-31", workpapers: {} }],
    staff: {},
  });
});
afterAll(() => firm.tearDown());

const labelled = (id: string) => readFileSync(join(labelledDir, "workpapers", `${id}.xlsx`));
function upload(fields: Record<string, string | Buffer>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === "string") data.set(name, value);
    else data.set(name, new File([new Uint8Array(value)], "workpaper.xlsx"));
  }
  return data;
}
const create = (fields: Record<string, string | Buffer>, who: Who = "junior") =>
  firm.call(who, "POST", "/work-items/workpaper", upload(fields));
const newId = async () => {
  const res = await create({ engagement: "TWB-FY26", file: labelled("W01") });
  return ((await res.json()) as { id: string }).id;
};
const send = (id: string, fields: Record<string, string | Buffer>, who: Who = "junior") =>
  firm.call(who, "PUT", `/work-items/${id}/workpaper`, upload(fields));
/** With the junior's word that another reference is meant: the labelled files all differ. */
const replace = (id: string, name: string, who: Who = "junior") =>
  send(id, { file: labelled(name), evenIfOtherReference: "true" }, who);
type Item = {
  type: string;
  revision: number;
  aiAssisted: boolean;
  updatedAt: string;
  content: WorkpaperContent;
};
const read = async (id: string) =>
  (await (await firm.call("junior", "GET", `/work-items/${id}`)).json()) as Item;

describe("uploading a workpaper", () => {
  it("keeps the sheet and lists it by its title", async () => {
    const res = await create({
      engagement: "TWB-FY26",
      file: labelled("W01"),
      aiAssisted: "true",
    });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const item = await read(id);
    expect(item).toMatchObject({ type: "workpaper", revision: 1, aiAssisted: true });
    expect(item.content.lines[0]).toMatchObject({ row: 10, source: "C-2", per_client: 120400 });

    const list = await firm.call("junior", "GET", "/work-items");
    const { items } = (await list.json()) as { items: { id: string; title: string }[] };
    expect(items.find((i) => i.id === id)?.title).toBe(item.content.header.title);
  });

  it("makes a new revision when it is uploaded again after a check", async () => {
    const id = await newId();
    expect(await (await replace(id, "W02")).json()).toEqual({
      revision: 1,
      updatedAt: expect.any(String),
    });
    const person = {
      user: { id: firm.ids.junior, name: "junior", email: "" },
      organization: { id: firm.organizationId, name: "" },
      role: "junior" as const,
    };
    await startCheck(firm.main.db, person, id, "check");
    expect(await (await replace(id, "W03")).json()).toEqual({
      revision: 2,
      updatedAt: expect.any(String),
    });
    expect((await read(id)).revision).toBe(2);
  });

  it("asks before a sheet with another reference takes the place of this one", async () => {
    const id = await newId();
    const now = (await read(id)).content.header.reference;
    const res = await send(id, { file: labelled("W03") });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: { code: "other_reference", references: { now, uploaded: "D-2" } },
    });
    expect((await read(id)).content.header.reference).toBe(now);
    // The same reference needs no question, however often it is uploaded.
    expect((await send(id, { file: labelled("W01") })).status).toBe(200);
    expect((await replace(id, "W03")).status).toBe(200);
    expect((await read(id)).content.header.reference).toBe("D-2");
    expect((await send(id, { file: labelled("W03") })).status).toBe(200);
  });

  it("never overwrites a change from elsewhere when it is told which version it follows on", async () => {
    const id = await newId();
    const { updatedAt } = await read(id);
    const follow = (name: string, version: string) =>
      send(id, { file: labelled(name), evenIfOtherReference: "true", updatedAt: version });
    const first = await follow("W03", updatedAt);
    expect(first.status).toBe(200);
    const next = (await first.json()) as { updatedAt: string };
    expect(next.updatedAt).toBe((await read(id)).updatedAt);
    // The same sheet, because its answer got lost, overwrites nothing.
    expect((await follow("W03", updatedAt)).status).toBe(200);

    await replace(id, "W01");
    const late = await follow("W03", next.updatedAt);
    expect(late.status).toBe(409);
    expect(await late.json()).toEqual({ error: { code: "changed_elsewhere" } });
    const kept = await read(id);
    expect(kept.content.header.reference).not.toBe("D-2");
    expect((await follow("W03", kept.updatedAt)).status).toBe(200);
    expect((await follow("W03", "yesterday")).status).toBe(422);
    // Nobody asked for a check.
    expect((await firm.call("junior", "GET", `/work-items/${id}/check`)).status).toBe(404);
  });

  it.each([
    ["C-2", " c-2 ", true],
    ["C-2", "", true],
    ["", "C-2", true],
    ["C-2", "C-3", false],
  ])("takes %j and %j for the same reference: %s", (now, uploaded, isSame) => {
    expect(isSameReference(now, uploaded)).toBe(isSame);
  });

  it("says what is wrong with the request or the file", async () => {
    const errorOf = async (res: Response) => ({ status: res.status, body: await res.json() });
    expect(await errorOf(await create({ engagement: "NOPE", file: labelled("W01") }))).toEqual({
      status: 422,
      body: { error: { code: "invalid_input", fields: ["engagement"] } },
    });
    expect(await errorOf(await create({ engagement: "TWB-FY26", file: "W01" }))).toEqual({
      status: 422,
      body: { error: { code: "invalid_input", fields: ["file"] } },
    });
    const text = { engagement: "TWB-FY26", file: Buffer.from("not a spreadsheet") };
    expect(await errorOf(await create(text))).toEqual({
      status: 422,
      body: { error: { code: "not_an_xlsx_file" } },
    });
    const large = { engagement: "TWB-FY26", file: Buffer.alloc(3 * 1024 * 1024) };
    expect(await errorOf(await create(large))).toEqual({
      status: 413,
      body: { error: { code: "file_too_large" } },
    });
  });

  it("never mixes emails and workpapers", async () => {
    const id = await newId();
    const content = { to: { type: "internal", name: "" }, subject: "", body: "", attachments: [] };
    const change = { content, updatedAt: new Date().toISOString() };
    const asEmail = await firm.call("junior", "PUT", `/work-items/${id}`, change);
    expect(await asEmail.json()).toEqual({ error: { code: "not_an_email" } });
    const email = await firm.call("junior", "POST", "/work-items", {
      type: "email",
      engagement: "TWB-FY26",
      content,
    });
    const { id: emailId } = (await email.json()) as { id: string };
    const asWorkpaper = await replace(emailId, "W01");
    expect(await asWorkpaper.json()).toEqual({ error: { code: "not_a_workpaper" } });
  });

  it("is for the junior who owns it", async () => {
    const id = await newId();
    expect((await replace(id, "W02", "otherJunior")).status).toBe(404);
    expect((await replace(id, "W02", "manager")).status).toBe(403);
    const file = { engagement: "TWB-FY26", file: labelled("W01") };
    expect((await create(file, "manager")).status).toBe(403);
  });
});

describe("the marks after a new version", () => {
  type View = {
    revision: number;
    findings: { id: string; span: { cells: string[] } | null }[];
    newVersion: { updatedAt: string; stillThere: { findingId: string; cells: string[] }[] } | null;
  };
  const check = async (id: string, method = "GET") =>
    (await (await firm.call("junior", method, `/work-items/${id}/check`)).json()) as View;
  /** Saves a sheet as an upload does, without a file for each one. */
  const save = async (id: string, content: WorkpaperContent) => {
    await replaceWorkpaper(firm.main.db, person(), id, content);
    return check(id);
  };
  const person = () => ({
    user: { id: firm.ids.junior, name: "junior", email: "" },
    organization: { id: firm.organizationId, name: "" },
    role: "junior" as const,
  });
  const places = ({ findings, newVersion }: View) =>
    newVersion?.stillThere.map(({ findingId, cells }) => {
      const was = findings.find(({ id }) => id === findingId)?.span?.cells;
      return `${was} ${cells}`;
    });
  /** Two lines without a source, and a wrong total. */
  const wrong = async (id: string) => {
    const { content } = await read(id);
    for (const line of content.lines.slice(0, 2)) line.source = "";
    content.totals.per_client = 1;
    return content;
  };

  beforeAll(async () => {
    const url = new URL("../../../data/firm/playbook.yaml", import.meta.url);
    const playbook = parsePlaybookYaml(readFileSync(url, "utf8"));
    const wanted = ["WP-REF-03", "WP-ACC-01"];
    const rules = playbook.rules.filter(({ id }) => wanted.includes(id));
    await loadPlaybook(firm.owner.db, firm.organizationId, { ...playbook, rules });
  });

  it("are those that still say the same, compared with the checked version", async () => {
    const id = await newId();
    const first = await wrong(id);
    await save(id, first);
    const checked = await check(id, "POST");
    expect(checked).toMatchObject({ revision: 1, newVersion: null });
    const total = `C${first.totals.row}`;
    expect(checked.findings.map(({ span }) => span?.cells.join())).toEqual(["B10", "B11", total]);

    const fixed = structuredClone(first);
    Object.assign(fixed.lines[0] as object, { source: "Bank statement" });
    const second = await save(id, fixed);
    expect(places(second)).toEqual(["B11 B11", `${total} ${total}`]);
    expect(second.newVersion?.updatedAt).toBe((await read(id)).updatedAt);
    // Nothing of the older sheet, and no rule.
    expect(Object.keys(second.newVersion ?? {})).toEqual(["updatedAt", "stillThere"]);
    expect(JSON.stringify(second)).not.toMatch(/WP-|"rule":\{/);

    // Several versions in a row: a cell that was changed back has its mark again.
    const back = structuredClone(first);
    Object.assign(back.lines[1] as object, { per_client: 5 });
    expect(places(await save(id, back))).toEqual(["B10 B10", "B11 B11"]);

    expect(await check(id, "POST")).toMatchObject({ revision: 2, newVersion: null });
  });

  it("go once the older text is deleted", async () => {
    const id = await newId();
    const first = await wrong(id);
    await save(id, first);
    await check(id, "POST");
    expect(places(await save(id, { ...first, conclusion: { row: 40, text: "" } }))).toHaveLength(3);
    const { db } = firm.owner;
    await db
      .update(workItemRevisions)
      .set({ content: null })
      .where(and(eq(workItemRevisions.workItemId, id), eq(workItemRevisions.number, 1)));
    expect(places(await check(id))).toEqual([]);
  });

  it("are for the junior only", async () => {
    const id = await newId();
    await check(id, "POST");
    for (const who of ["manager", "admin", "otherJunior"] as Who[]) {
      const { status } = await firm.call(who, "GET", `/work-items/${id}/check`);
      expect([403, 404], who).toContain(status);
    }
  });
});
