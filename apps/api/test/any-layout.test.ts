/**
 * Workpapers in a layout of the firm's own, over HTTP (M17.5): read with the firm's words, asked
 * about, checked at their own cells, coached, shared and cleared. The second firm's sheets.
 */
import { readFileSync } from "node:fs";
import {
  parsePlaybookYaml,
  type SheetChoice,
  type SheetLayout,
  type WorkpaperContent,
} from "@groundwork/core";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { read } from "../scripts/firms.js";
import { secondFirmSettings } from "../scripts/second-firm-settings.js";
import { buildSecondFirm, partsFile, sheetFile } from "../scripts/second-firm-workpapers.js";
import * as s from "../src/db/schema.js";
import { loadRegister, parseRegister } from "../src/firm/register.js";
import { loadPlaybook } from "../src/playbook/playbook.js";
import { runRetention } from "../src/work/retention.js";
import { fakeJudge } from "./fakes.js";
import { createTestFirm, type Who } from "./firm.js";

vi.setConfig({ testTimeout: 60_000 });

const playbook = parsePlaybookYaml(read("data/second-firm/playbook.yaml"));
const markRule = playbook.rules.find(({ id }) => id === "TW-MARK-01");
const workIn = (prompt: string) => /<work>([\s\S]*)<\/work>/.exec(prompt)?.[1] ?? "";
/** Stands for the model: it only knows that "✓" isn't one of the firm's marks. */
const model = fakeJudge((prompt) =>
  prompt.includes(markRule?.statement ?? "?") && workIn(prompt).includes("✓")
    ? { violated: true, quote: "✓" }
    : {},
);
const firm = createTestFirm("any-layout-test", model.ai);
const { db } = firm.owner;

beforeAll(async () => {
  await firm.setUp();
  await loadPlaybook(db, firm.organizationId, playbook);
  await loadRegister(
    db,
    firm.organizationId,
    parseRegister(read("data/second-firm/register.yaml")),
  );
  const settings = { settings: secondFirmSettings(), changedAt: null };
  expect((await firm.call("admin", "PUT", "/admin/sheet-words", settings)).status).toBe(200);
});
afterAll(() => firm.tearDown());

type How = { anyLayout?: boolean; answers?: SheetChoice[] };
const formOf = (bytes: Uint8Array, { anyLayout = true, answers }: How, more = {}) => {
  const data = new FormData();
  data.set("file", new File([new Uint8Array(bytes)], "workpaper.xlsx"));
  if (anyLayout) data.set("anyLayout", "true");
  if (answers) data.set("answers", JSON.stringify(answers));
  for (const [name, value] of Object.entries(more)) data.set(name, String(value));
  return data;
};
const upload = (bytes: Uint8Array, how: How = {}) =>
  firm.call(
    "junior",
    "POST",
    "/work-items/workpaper",
    formOf(bytes, how, { engagement: "BRO-2026-AUD" }),
  );
const uploadAgain = (id: string, bytes: Uint8Array, how: How = {}) =>
  firm.call("junior", "PUT", `/work-items/${id}/workpaper`, formOf(bytes, how));
const get = async <T>(who: Who, path: string) =>
  (await (await firm.call(who, "GET", path)).json()) as T;
const created = async (res: Response) => {
  const body = (await res.json()) as { id: string };
  expect(res.status, JSON.stringify(body)).toBe(201);
  return body.id;
};
const bytesOf = (file: string) => new Uint8Array(readFileSync(sheetFile(file)));
const changed = async (
  file: string,
  change: (sheet: ExcelJS.Worksheet, book: ExcelJS.Workbook) => void,
) => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(sheetFile(file));
  change(book.worksheets[0] as ExcelJS.Worksheet, book);
  return new Uint8Array(await book.xlsx.writeBuffer());
};
type Sheet = Omit<WorkpaperContent, "layout"> & { layout: SheetLayout };
type Item = {
  content: WorkpaperContent | null;
  sheet?: Sheet;
  notApplying?: { id: string }[];
  missing?: object[];
};
const itemOf = (id: string) => get<Item>("junior", `/work-items/${id}`);

/** Checks it and gives what was found, by rule. */
async function findingsOf(id: string) {
  const res = await firm.call("junior", "POST", `/work-items/${id}/check`, {});
  expect(res.status).toBe(200);
  await firm.background.idle();
  const check = await get<{ status: string }>("junior", `/work-items/${id}/check`);
  expect(check.status).toBe("done");
  const rows = await db
    .select({ rule: s.rules.key, span: s.findings.span })
    .from(s.findings)
    .innerJoin(s.checks, eq(s.checks.id, s.findings.checkId))
    .innerJoin(s.workItemRevisions, eq(s.workItemRevisions.id, s.checks.revisionId))
    .innerJoin(s.ruleVersions, eq(s.ruleVersions.id, s.findings.ruleVersionId))
    .innerJoin(s.rules, eq(s.rules.id, s.ruleVersions.ruleId))
    .where(eq(s.workItemRevisions.workItemId, id));
  return byRule(
    rows.map(({ rule, span }) => ({ rule, cells: span && "cells" in span ? span.cells : [] })),
  );
}
type Finding = { rule: string; cells: string[] };
const byRule = (all: Finding[]) => {
  const cells = new Map<string, string[]>();
  for (const one of all) cells.set(one.rule, [...(cells.get(one.rule) ?? []), ...one.cells]);
  return Object.fromEntries([...cells].map(([rule, names]) => [rule, names.sort()]).sort());
};
type Expected = { findings: { rule: string | null; today: string; cells: string[] }[] };
const expectedIn = (file: string) =>
  byRule(
    (parse(readFileSync(partsFile(file), "utf8")) as Expected).findings.flatMap(
      ({ rule, cells }) => (rule ? [{ rule, cells }] : []),
    ),
  );

const both = buildSecondFirm().flatMap(({ own, first }) =>
  first ? [[own.file, first.file] as const] : [],
);
/** TQ02 with both amount columns headed "Amount": D is the audit's, E the client's. */
const AMOUNTS: SheetChoice[] = [
  { about: "per_audit", wants: "column", cells: ["D11"] },
  { about: "per_client", wants: "column", cells: ["E11"] },
];

describe("a check", () => {
  it.each(both)("finds the same in %s as in %s, each at its own cells", async (own, first) => {
    for (const file of [own, first]) {
      const id = await created(await upload(bytesOf(file)));
      expect(await findingsOf(id), file).toEqual(expectedIn(file));
    }
    expect(Object.keys(expectedIn(own))).toEqual(Object.keys(expectedIn(first)));
  });

  it.each([
    ["TQ07.xlsx", "TQ01.xlsx"],
    ["TQ08.xlsx", "TQ02.xlsx"],
  ])("finds in %s what it finds in %s", async (file, original) => {
    const id = await created(await upload(bytesOf(file)));
    expect(Object.keys(await findingsOf(id))).toEqual(Object.keys(expectedIn(original)));
  });

  it("leaves out the rules that a sheet has nothing for, and says which", async () => {
    const id = await created(await upload(bytesOf("TQ09.xlsx")));
    expect(await itemOf(id)).toMatchObject({
      missing: [{ name: "objective", word: "Purpose", required: false }],
      notApplying: [{ id: "TW-PURP-01", title: "The purpose names account and assertions" }],
    });
    const asked = model.requests.length;
    expect(await findingsOf(id)).toEqual({});
    const prompts = model.requests.slice(asked).map(({ prompt }) => prompt);
    const purpose = playbook.rules.find((rule) => rule.id === "TW-PURP-01")?.statement ?? "?";
    expect(prompts.length).toBeGreaterThan(0);
    expect(prompts.filter((prompt) => prompt.includes(purpose))).toEqual([]);
  });

  it("has a finding about a part that has to be there and isn't", async () => {
    const without = await changed("TQ01.xlsx", (sheet) => {
      for (const cell of ["A5", "B5"]) sheet.getCell(cell).value = null;
    });
    const id = await created(await upload(without));
    const item = await itemOf(id);
    expect(item.sheet?.layout.parts.conclusion).toBeUndefined();
    // With the firm's word, and that the check will say so too.
    expect(item.missing).toEqual([{ name: "conclusion", word: "Result", required: true }]);
    expect(await findingsOf(id)).toEqual({ "TW-RES-01": [] });
  });
});

describe("questions", () => {
  type Unclear = {
    error: { code: string; questions: { about: string[]; candidates: { cell: string }[] }[] };
  };

  it("come back with their cells, and nothing is stored or checked before they are answered", async () => {
    const count = async () =>
      (await get<{ items: unknown[] }>("junior", "/work-items")).items.length;
    const before = await count();
    const res = await upload(bytesOf("TQ10.xlsx"));
    expect(res.status).toBe(422);
    const { error } = (await res.json()) as Unclear;
    expect(error).toMatchObject({
      ...{ code: "sheet_unclear", sheet: "Testwork" },
      questions: [
        {
          about: ["per_client", "per_audit"],
          candidates: [{ cell: "D11", value: "Amount" }, { cell: "E11" }],
          asks: [{ about: "per_client", wants: "column" }, { about: "per_audit" }],
        },
      ],
    });
    expect(await count()).toBe(before);

    const id = await created(await upload(bytesOf("TQ10.xlsx"), { answers: AMOUNTS }));
    expect(await findingsOf(id)).toEqual(expectedIn("TQ02.xlsx"));
    // The firm's words are as they were.
    const { words } = await get<{ words: unknown }>("admin", "/admin/sheet-words");
    expect(words).toEqual(secondFirmSettings().words);
  });

  it("come with the firm's word for what is asked, and with the rows around", async () => {
    const { error } = (await (await upload(bytesOf("TQ10.xlsx"))).json()) as {
      error: { questions: object[]; around: { cell: string; value: unknown }[] };
    };
    expect(error.questions).toMatchObject([
      { asks: [{ word: "Per books", isSignOff: false }, { word: "Per support" }] },
    ]);
    const around = new Map(error.around.map(({ cell, value }) => [cell, value]));
    expect(around.get("D11")).toBe("Amount");
    expect(around.get("B12")).toBeDefined();
    // Not the whole sheet: only what helps to find the place.
    const rows = [...around.keys()].map((cell) => Number(/\d+/.exec(cell)?.[0]));
    expect([Math.min(...rows) >= 8, Math.max(...rows)]).toEqual([true, 14]);
  });

  it("can be asked again when an answer was wrong", async () => {
    const swapped = AMOUNTS.map((choice, i) => ({ ...choice, cells: [["E11"], ["D11"]][i] }));
    const wrong = { answers: swapped as SheetChoice[] };
    const id = await created(await upload(bytesOf("TQ10.xlsx"), wrong));
    const again = (how: How) =>
      firm.call(
        "junior",
        "PUT",
        `/work-items/${id}/workpaper`,
        formOf(bytesOf("TQ10.xlsx"), how, { askAgain: true }),
      );
    expect((await again({})).status).toBe(422);
    expect((await again({ answers: AMOUNTS })).status).toBe(200);
    expect((await itemOf(id)).sheet?.layout.columns).toMatchObject({
      ...{ per_audit: { letter: "D" }, per_client: { letter: "E" } },
    });
  });

  it.each<[string, SheetChoice[]]>([
    ["a cell nobody offered", [{ about: "per_audit", wants: "column", cells: ["F11"] }]],
    ["a part that is clear", [...AMOUNTS, { about: "client", wants: "value", cells: ["B3"] }]],
  ])("take no answer about %s", async (_, answers) => {
    const res = await upload(bytesOf("TQ10.xlsx"), { answers });
    expect(await res.json()).toEqual({ error: { code: "invalid_input", fields: ["answers"] } });
  });

  it("aren't asked again for the next version while the cells say the same", async () => {
    const id = await created(await upload(bytesOf("TQ10.xlsx"), { answers: AMOUNTS }));
    const next = await changed("TQ10.xlsx", (sheet) => {
      sheet.getCell("D12").value = 1;
    });
    expect((await uploadAgain(id, next)).status).toBe(200);
    expect((await itemOf(id)).sheet?.lines[0]).toMatchObject({ per_audit: 1 });
    // With another row above, the answers would name other cells.
    const moved = await changed("TQ10.xlsx", (sheet) => {
      sheet.insertRow(1, ["Draft"]);
    });
    const res = await uploadAgain(id, moved);
    expect([res.status, ((await res.json()) as Unclear).error.code]).toEqual([
      422,
      "sheet_unclear",
    ]);
    // Nor do they count for another piece of work.
    expect((await upload(bytesOf("TQ10.xlsx"))).status).toBe(422);
  });

  it("are asked about two sheets that can both be the workpaper", async () => {
    const two = await changed("TQ01.xlsx", (sheet, book) => {
      const copy = book.addWorksheet("Old");
      sheet.eachRow((row, r) => {
        row.eachCell((cell, c) => {
          copy.getCell(r, c).value = cell.value;
        });
      });
    });
    const { error } = (await (await upload(two)).json()) as Unclear;
    expect(error.questions).toMatchObject([{ about: ["sheet"], options: ["Testwork", "Old"] }]);
    const answers: SheetChoice[] = [{ about: "sheet", wants: "sheet", option: "Old" }];
    const id = await created(await upload(two, { answers }));
    expect((await itemOf(id)).sheet?.layout.sheet).toBe("Old");
  });
});

describe("today's pages", () => {
  it("get no sheet that they would draw as ours", async () => {
    const res = await upload(bytesOf("TQ01.xlsx"), { anyLayout: false });
    expect([res.status, await res.json()]).toEqual([
      ...[
        422,
        {
          error: {
            code: "not_the_template",
            issues: [{ problem: "sheet_missing", expected: "WP" }],
          },
        },
      ],
    ]);
    const template = await created(
      await upload(bytesOf("TQ01-first-layout.xlsx"), { anyLayout: false }),
    );
    const item = await itemOf(template);
    expect(item.content?.header.reference).toBe("2100.1");
    expect(item).not.toHaveProperty("sheet");
    const other = await itemOf(await created(await upload(bytesOf("TQ01.xlsx"))));
    expect(other.content).toBeNull();
    expect(other.sheet).toMatchObject({ header: { reference: "2100.1" } });
  });
});

describe("everything after the check", () => {
  it("follows the cells: marks, the mentor, a report, a dispute, sharing and retention", async () => {
    const id = await created(await upload(bytesOf("TQ06.xlsx")));
    await findingsOf(id);
    type Thread = { id: string; messages: { text: string }[] };
    type View = {
      findings: { id: string; threadId: string; span: { cells: string[] } | null }[];
      threads: Thread[];
      newVersion: { stillThere: { findingId: string; cells: string[] }[] } | null;
    };
    const view = await get<View>("junior", `/work-items/${id}/check`);
    const at = (cell: string) => view.findings.find(({ span }) => span?.cells[0] === cell);
    // The result is at the top of this sheet, not at its end.
    const about = view.threads.find((one) => one.id === at("B5")?.threadId);
    const said = view.threads.flatMap(({ messages }) => messages.map(({ text }) => text)).join(" ");
    expect(said).not.toContain("the end of this workpaper");
    expect(about).toBeDefined();

    // The columns of the sheet's own can be pointed at too.
    const report = (cells: string[]) =>
      firm.call("junior", "POST", `/work-items/${id}/missed-problems`, {
        ...{ rule: null, place: { cells }, note: "Nobody followed up.", revision: 1 },
      });
    expect((await report(["G12"])).status).toBe(201);
    expect((await report(["J40"])).status).toBe(422);
    const queue = await get<{ items: Item[] }>("admin", "/admin/missed-problems");
    expect(queue.items[0]).toMatchObject({
      content: null,
      sheet: { layout: { sheet: "Testwork" } },
    });
    for (const key of ["answers", "unused"]) {
      expect(queue.items[0]?.sheet?.layout).not.toHaveProperty(key);
    }

    // A row above moves everything, and each mark goes along.
    const moved = await changed("TQ06.xlsx", (sheet) => {
      sheet.insertRow(1, ["Draft"]);
    });
    expect((await uploadAgain(id, moved)).status).toBe(200);
    const next = await get<View>("junior", `/work-items/${id}/check`);
    const now = new Map(next.newVersion?.stillThere.map((one) => [one.findingId, one.cells]));
    expect(["G2", "B5", "B20"].map((cell) => now.get(at(cell)?.id ?? ""))).toEqual([
      ...[["G3"], ["B6"], ["B21"]],
    ]);

    const submitted = await firm.call("junior", "POST", `/work-items/${id}/submit`, {
      evenIfHeldBack: true,
    });
    expect(submitted.status).toBe(200);
    await firm.background.idle();
    const shared = await firm.call("junior", "POST", "/me/shared-examples", {
      ...{ workItemId: id, note: "My first one." },
    });
    expect(shared.status).toBe(201);
    type ManagerView = { sharedExamples: unknown[]; sharedSheets?: { sheet: Sheet }[] };
    const mine = await get<ManagerView>("junior", "/me/manager-view");
    const theirs = await get<ManagerView>("manager", `/team/juniors/${firm.ids.junior}`);
    expect(theirs).toEqual(mine);
    expect(theirs.sharedExamples).toEqual([]);
    expect(theirs.sharedSheets).toMatchObject([{ sheet: { header: { title: "Inventory" } } }]);
    const layout = theirs.sharedSheets?.[0]?.sheet.layout;
    expect(layout).not.toHaveProperty("answers");
    expect(layout).not.toHaveProperty("unused");

    const later = (days: number) => new Date(Date.now() + days * 86_400_000);
    for (const days of [100, 200]) await runRetention(firm.main.db, later(days));
    const rows = await db
      .select({ content: s.workItemRevisions.content })
      .from(s.workItemRevisions)
      .where(eq(s.workItemRevisions.workItemId, id));
    expect(rows.map(({ content }) => content)).toEqual([null, null]);
  });

  it("goes on as ever for a sheet that was stored before layouts existed", async () => {
    const id = await created(await upload(bytesOf("TQ06-first-layout.xlsx"), { anyLayout: false }));
    const item = await itemOf(id);
    // Written as the service did it before: the parts, and not a word about cells.
    const { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion } =
      item.content as WorkpaperContent;
    const old = { header, signoff, lines, totals, trial_balance, unreconciled, legend, conclusion };
    const where = eq(s.workItemRevisions.workItemId, id);
    await db.update(s.workItemRevisions).set({ content: old }).where(where);

    expect((await itemOf(id)).content).toEqual(old);
    expect(await findingsOf(id)).toEqual(expectedIn("TQ06-first-layout.xlsx"));
    const next = await changed("TQ06-first-layout.xlsx", (sheet) => {
      sheet.getCell("D10").value = 1;
    });
    expect((await uploadAgain(id, next, { anyLayout: false })).status).toBe(200);
    type View = { newVersion: { stillThere: { cells: string[] }[] } };
    const { newVersion } = await get<View>("junior", `/work-items/${id}/check`);
    expect(newVersion.stillThere.map(({ cells }) => cells)).toContainEqual(["B3"]);

    const submit = { evenIfHeldBack: true };
    await firm.call("junior", "POST", `/work-items/${id}/submit`, submit);
    await firm.background.idle();
    await firm.call("junior", "POST", "/me/shared-examples", { workItemId: id, note: "" });
    type ManagerView = { sharedExamples: { content: unknown }[] };
    const view = await get<ManagerView>("manager", `/team/juniors/${firm.ids.junior}`);
    expect(view.sharedExamples).toMatchObject([{ content: { header } }]);
    for (const days of [100, 200]) {
      await runRetention(firm.main.db, new Date(Date.now() + days * 86_400_000));
    }
    expect((await itemOf(id)).content).toBeNull();
  });
});
