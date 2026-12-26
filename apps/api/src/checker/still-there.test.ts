/** Which marks of a workpaper stay after a new version (M3.10). */
import {
  CHECK_FUNCTIONS,
  type CheckFunction,
  type Rule,
  runRule,
  type WorkpaperContent,
  type WorkpaperWork,
} from "@groundwork/core";
import { beforeAll, describe, expect, it } from "vitest";
import { loadLabelledWorkpapers } from "../labelled/format.js";
import { playbook, workpaperWork } from "../labelled/work.js";
import {
  CHECKED_BY_CODE,
  type Found,
  JUDGED_BY_MODEL,
  stillThere,
  wordsOf,
} from "./still-there.js";

const rules = playbook.rules.filter((rule) => rule.applies_to === "workpaper");
const ruleOf = (id: string) => rules.find((rule) => rule.id === id) as Rule;

type Sheet = WorkpaperContent;
const line = (row: number, description: string, part: Partial<Sheet["lines"][number]> = {}) => ({
  ...{ row, description, source: `Stmt ${row}`, per_client: 100, per_audit: 100 },
  ...{ difference: 0, tick: "B", ...part },
});
const sheet: Sheet = {
  header: {
    ...{ client: "Tidewater", period_end: "31.12.2026", reference: "C-1" },
    ...{ title: "Cash", objective: "Cash testing" },
  },
  signoff: {
    preparer: { initials: "LF", date: "08.01.2027" },
    reviewer: { initials: "LF", date: "07.01.2027" },
  },
  lines: [
    line(10, "Account 1", { source: "" }),
    line(11, "Account 2", { per_audit: 90, tick: "*" }),
    line(12, "Petty cash", { source: "C-7" }),
  ],
  totals: { row: 13, per_client: 310, per_audit: 290, difference: 0, tick: "^" },
  trial_balance: { row: 14, reference: "B-1", amount: 300, tick: "T" },
  unreconciled: { row: 15, amount: 5 },
  legend: [
    { row: 18, symbol: "B", meaning: "Checked" },
    { row: 19, symbol: "^", meaning: "Footed" },
  ],
  conclusion: { row: 22, text: "Looks fine." },
};
/** The next version: a copy, changed. */
const next = (change: (sheet: Sheet) => void, from = sheet) => {
  const copy = structuredClone(from);
  change(copy);
  return copy;
};
/** Rows below move down by one, as in a spreadsheet. */
const insertAt = (row: number, description: string, part = {}) =>
  next((now) => {
    const { lines, legend, totals, trial_balance, unreconciled, conclusion } = now;
    for (const one of [...lines, ...legend, totals, trial_balance, unreconciled, conclusion]) {
      if (one.row >= row) one.row++;
    }
    now.lines.push(line(row, description, part));
    now.lines.sort((a, b) => a.row - b.row);
  });

const at = (rule: string, ...cells: string[]): Found => ({
  id: rule,
  rule: ruleOf(rule),
  location: ruleOf(rule).location,
  span: { cells },
});
/** Where the mark is now, or undefined if it went away. */
const now = (found: Found, current: Sheet, was = sheet) =>
  stillThere([found], was, current)[0]?.cells.join(" ");

describe("what each rule looks at", () => {
  it("is written down for every workpaper rule of the playbook and every check in code", () => {
    const functions = Object.entries(CHECK_FUNCTIONS)
      .filter(([, type]) => type === "workpaper")
      .map(([name]) => name as CheckFunction);
    expect(
      functions.filter((name) => !CHECKED_BY_CODE[name]),
      "add these to CHECKED_BY_CODE: until then, any change to the sheet takes their marks away",
    ).toEqual([]);
    const judged = rules.filter(({ check }) => check.type === "ai_judged");
    expect(
      judged.filter(({ id }) => !JUDGED_BY_MODEL[id]).map(({ id }) => id),
      "add these to JUDGED_BY_MODEL: until then, any change to the sheet takes their marks away",
    ).toEqual([]);
    expect(Object.keys(JUDGED_BY_MODEL).sort()).toEqual(judged.map(({ id }) => id).sort());
  });

  it("was decided for the words the rule has now", () => {
    const judged = Object.entries(JUDGED_BY_MODEL).filter(([, { words }]) => words);
    const fits = judged.map(([id]) => [id, wordsOf(ruleOf(id))]);
    expect(
      judged.map(([id, { words }]) => [id, words]),
      "the rule's words changed: does it still look at the same parts? Then enter the new value",
    ).toEqual(fits);
  });

  it("is the whole sheet for a rule or a wording that nobody has looked at", () => {
    const objective = at("WP-REF-02", "B5");
    const change = next(({ lines }) => {
      (lines[0] as Sheet["lines"][number]).source = "Stmt 1";
    });
    expect(now(objective, change)).toBe("B5");
    expect(now({ ...objective, rule: { ...objective.rule, id: "OUR-01" } }, change)).toBe(
      undefined,
    );
    const { check } = objective.rule;
    if (check.type !== "ai_judged") throw new Error("not judged");
    const reworded = { ...check, criterion: `${check.criterion} It fits the lines.` };
    expect(now({ ...objective, rule: { ...objective.rule, check: reworded } }, change)).toBe(
      undefined,
    );
    // The model quoted something outside the rule's own part.
    expect(now({ ...objective, location: "wp.lines", span: { cells: ["A10"] } }, change)).toBe(
      undefined,
    );
  });

  const source = (now: Sheet) => {
    (now.lines[1] as Sheet["lines"][number]).source = "Letter 4";
  };
  const amount = (now: Sheet) => {
    (now.lines[1] as Sheet["lines"][number]).per_audit = 100;
  };
  const legend = (now: Sheet) => void now.legend.push({ row: 20, symbol: "*", meaning: "Agreed" });
  const meaning = (now: Sheet) => {
    (now.legend[1] as Sheet["legend"][number]).meaning = "Recalculated";
  };
  const total = (now: Sheet) => {
    now.totals.per_client = 300;
  };
  const shown = (now: Sheet) => {
    now.unreconciled.amount = 10;
  };
  const conclusion = (now: Sheet) => {
    now.conclusion.text = "Cash exists and is complete.";
  };
  const title = (now: Sheet) => {
    now.header.title = "Cash at bank";
  };
  const period = (now: Sheet) => {
    now.header.period_end = "31.12.2025";
  };
  const preparer = (now: Sheet) => {
    now.signoff.preparer.initials = "PN";
  };
  const changes = {
    ...{ source, amount, legend, meaning, total, shown, conclusion, title, period, preparer },
  };
  const all = Object.keys(changes).join(" ");
  it.each([
    ["WP-REF-01", ["B5"], ""],
    ["WP-REF-02", ["B5"], "title"],
    ["WP-REF-03", ["B10"], ""],
    ["WP-REF-04", ["B12"], ""],
    ["WP-SIGN-01", ["C6"], ""],
    ["WP-SIGN-02", ["B7"], "preparer"],
    ["WP-TICK-01", ["F11"], "legend"],
    ["WP-TICK-02", ["B18"], ""],
    ["WP-ACC-01", ["C13"], "total"],
    ["WP-ACC-01", ["D13"], "amount"],
    ["WP-ACC-02", ["E11"], "amount"],
    ["WP-ACC-03", ["D13", "D14"], "shown"],
    ["WP-CONC-01", ["A22"], "conclusion"],
    ["WP-CONC-02", ["A22"], "total shown conclusion title"],
    ["WP-CONC-03", ["A22"], all],
    ["WP-CONC-04", ["A22"], all],
    ["WP-EVID-01", ["B12"], all],
    ["WP-EVID-02", ["B12"], all],
  ])("%s at %s: its mark goes with %s", (rule, cells, goes) => {
    const gone = Object.entries(changes)
      .filter(([, change]) => now(at(rule, ...cells), next(change)) === undefined)
      .map(([name]) => name);
    expect(gone.join(" ")).toBe(goes);
  });

  it("can depend on a named condition that no longer holds", () => {
    const rule = { ...ruleOf("WP-CONC-01"), applies_when: { scope: "item", when: [] } } as Rule;
    const found = { ...at("WP-CONC-01", "A22"), rule };
    expect(now(found, sheet)).toBe("A22");
    rule.applies_when.when = ["has_exceptions"];
    expect(now(found, sheet)).toBe("A22");
    const settled = next((sheet) => void Object.assign(sheet.unreconciled, { amount: 0 }));
    expect(now(found, settled)).toBeUndefined();
  });
});

describe("the place of a mark", () => {
  it("moves along with its line, and with what is below the table", () => {
    const current = insertAt(10, "Deposit");
    expect(now(at("WP-REF-03", "B10"), current)).toBe("B11");
    expect(now(at("WP-ACC-02", "E11"), current)).toBe("E12");
    expect(now(at("WP-TICK-02", "B18"), current)).toBe("B19");
    expect(now(at("WP-CONC-01", "A22"), current)).toBe("A23");
    expect(now(at("WP-SIGN-02", "B7"), current)).toBe("B7");
    // The sum has another part now.
    expect(now(at("WP-ACC-01", "C13"), current)).toBeUndefined();
    expect(now(at("WP-ACC-03", "D13", "D14"), current)).toBe("D14 D15");
  });

  it("stays with a line whose other cells were corrected", () => {
    const current = next(({ lines }) => {
      Object.assign(lines[0] as object, { per_audit: 95, difference: 5, tick: "^" });
    });
    expect(now(at("WP-REF-03", "B10"), current)).toBe("B10");
  });

  it("goes when the line is gone, renamed or split", () => {
    const missing = at("WP-REF-03", "B10");
    expect(
      now(
        missing,
        next(({ lines }) => void lines.shift()),
      ),
    ).toBeUndefined();
    const renamed = next(
      ({ lines }) => void Object.assign(lines[0] as object, { description: "" }),
    );
    expect(now(missing, renamed)).toBeUndefined();
    const split = insertAt(11, "Account 1, second part", { per_client: 40, per_audit: 40 });
    Object.assign(split.lines[0] as object, { per_client: 60, per_audit: 60 });
    expect(now(missing, split)).toBeUndefined();
  });

  it("goes when two lines have the same name and it isn't clear which one is meant", () => {
    const twice = next(({ lines }) => {
      Object.assign(lines[1] as object, { description: "Account 1", source: "" });
    });
    const first = at("WP-REF-03", "B10");
    const second = at("WP-REF-03", "B11");
    expect(now(first, insertAt(10, "Account 1", { source: "" }))).toBeUndefined();
    const removed = next(({ lines }) => void lines.shift(), twice);
    expect(now(second, removed, twice)).toBeUndefined();
    // Nothing moved, and this one is as it was.
    const other = next((sheet) => void Object.assign(sheet.header, { title: "Bank" }), twice);
    expect(now(first, other, twice)).toBe("B10");
    const edited = next(({ lines }) => void Object.assign(lines[0] as object, { tick: "" }), twice);
    expect(now(first, edited, twice)).toBeUndefined();
    expect(now(second, edited, twice)).toBe("B11");
  });

  it("goes when one of its cells changed", () => {
    const signed = at("WP-SIGN-01", "B6", "C6");
    expect(now(signed, sheet)).toBe("B6 C6");
    const dated = next(({ signoff }) => void Object.assign(signoff.preparer, { date: "" }));
    expect(now(signed, dated)).toBeUndefined();
  });

  it("is there again when a change was taken back", () => {
    for (const { id, location } of rules) {
      const cell = { "wp.conclusion": "A22", "wp.legend": "B18" }[location as string] ?? "B10";
      expect(now(at(id, cell), structuredClone(sheet)), id).toBe(cell);
    }
  });

  it("isn't guessed for a problem without cells, or a cell that isn't in the sheet", () => {
    expect(now({ ...at("WP-REF-03"), span: null }, sheet)).toBeUndefined();
    expect(now(at("WP-REF-03", "B40"), sheet)).toBeUndefined();
  });
});

describe("with the labelled workpapers", () => {
  let works: WorkpaperWork[];
  beforeAll(async () => {
    works = await Promise.all(loadLabelledWorkpapers().map(workpaperWork));
  });

  /** Versions with one thing changed in them, in every place there is. */
  function* versionsOf(was: Sheet): Generator<Sheet> {
    const texts = (from: object, key: string) => ({ from, key });
    const holders = (sheet: Sheet) => [
      ...Object.keys(sheet.header).map((key) => texts(sheet.header, key)),
      ...[sheet.signoff.preparer, sheet.signoff.reviewer, sheet.totals, sheet.trial_balance]
        .concat(sheet.unreconciled as never, sheet.conclusion as never)
        .concat(sheet.lines as never, sheet.legend as never)
        .flatMap((one) =>
          Object.keys(one)
            .filter((key) => key !== "row")
            .map((key) => texts(one, key)),
        ),
    ];
    const values = [0, 100, null, "", "LF", "B", "C-2", "01.02.2027"];
    for (let i = 0; i < holders(was).length; i++) {
      for (const value of values) {
        const copy = structuredClone(was);
        const { from, key } = holders(copy)[i] as { from: Record<string, unknown>; key: string };
        const isAmount = typeof from[key] === "number" || from[key] === null;
        if (isAmount === (typeof value === "string")) continue;
        from[key] = value;
        yield copy;
      }
    }
    for (let i = 0; i < was.lines.length; i++) {
      yield next(({ lines }) => void lines.splice(i, 1), was);
    }
    yield next((sheet) => {
      const rows = sheet.lines.map(({ row }) => row);
      sheet.lines = sheet.lines.toReversed().map((one, i) => ({ ...one, row: rows[i] as number }));
    }, was);
    for (let i = 0; i < was.legend.length; i++) {
      yield next(({ legend }) => void legend.splice(i, 1), was);
    }
  }

  it("never leaves a mark on a cell where the same check wouldn't find it any more", () => {
    let stayed = 0;
    let gone = 0;
    for (const work of works) {
      const found = rules.flatMap((rule) => {
        const outcome = runRule(rule, work);
        const problems = outcome.kind === "applied" ? outcome.problems : [];
        return problems.map((problem, i): Found => {
          return { id: `${rule.id} ${i}`, rule, ...problem, span: problem.span ?? null };
        });
      });
      if (found.length === 0) continue;
      for (const content of versionsOf(work.content)) {
        const stays = stillThere(found, work.content, content);
        gone += found.length - stays.length;
        for (const { findingId, cells } of stays) {
          const { rule } = found.find(({ id }) => id === findingId) as Found;
          const outcome = runRule(rule, { ...work, content });
          const places = outcome.kind === "applied" ? outcome.problems : [];
          const names = places.map(({ span }) => (span && "cells" in span ? span.cells : []));
          const isFound = names.some((name) => cells.every((cell) => name.includes(cell)));
          expect(isFound, `${rule.id} at ${cells}`).toBe(true);
          stayed++;
        }
      }
    }
    expect(stayed).toBeGreaterThan(gone);
    expect(gone).toBeGreaterThan(0);
  });
});
