/** When a junior's mark counts as having found a planted problem (M15.2). Made by hand, except
 * for the last part, which asks the same of every real draft. */
import type { Location, WorkpaperContent } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { answerOf, draftOf, exerciseIds } from "../exercises/exercises.js";
import type { Change, ExerciseWork, Plant } from "../exercises/plant.js";
import { isAtPlace, type MarkPlace } from "./match.js";

const BODY = `Dear Ben,

The list is attached. We use the same layout with Northgate Logistics. It is quick to set up.

These figures are draft and may be subject to change. Do not share them.

Kind regards,

Lena Fischer
Audit Intern

CONFIDENTIAL: For the recipient only. If you got it in error, please inform us.`;
const email: ExerciseWork = {
  type: "email",
  content: {
    to: { type: "client", client: "TWB", name: "Ben" },
    subject: "[TWB-FY27] The list",
    body: BODY,
    attachments: [],
  },
};
const words = (text: string) => {
  const start = BODY.indexOf(text);
  if (start < 0) throw new Error(`no "${text}"`);
  return { start, end: start + text.length };
};
const plant = (
  places: Plant["places"],
  changes: Change[] = [],
  accept: Plant["accept"] = [],
): Plant => ({
  rule: "R",
  subtlety: "subtle",
  consequence: "",
  places,
  changes,
  accept,
});
const reworded = (now: string): Change => ({
  ...{ in: "body", was: "other words", now },
  span: words(now),
});
const marked = (text: string): MarkPlace => ({ location: "email.body", span: words(text) });
const missing = (location: Location): MarkPlace => ({ location, span: null });

describe("words of an email", () => {
  const named = plant([
    { location: "email.body", span: words("Northgate Logistics"), quote: "Northgate Logistics" },
  ]);
  it.each([
    ["exactly the words", "Northgate Logistics", true],
    ["a part of them", "Northgate", true],
    ["their sentence", "We use the same layout with Northgate Logistics.", true],
    ["their paragraph", BODY.split("\n\n")[1] ?? "", true],
    ["the sentence before", "The list is attached.", false],
    ["the words up to them", "the same layout with ", false],
    ["two paragraphs", BODY.split("\n\n").slice(1, 3).join("\n\n"), false],
    ["the whole message", BODY, false],
  ])("marking %s", (_, text, expected) => {
    expect(isAtPlace(marked(text), named, email)).toBe(expected);
  });

  it("don't mind an empty line that was marked along", () => {
    const { start, end } = words("It is quick to set up.");
    const mark: MarkPlace = { location: "email.body", span: { start: start - 30, end: end + 2 } };
    expect(isAtPlace(mark, named, email)).toBe(true);
  });

  it("aren't found by marking nothing but spaces, or the same place in the subject", () => {
    const { start } = words("Northgate Logistics");
    const space = { start: start + 9, end: start + 10 };
    expect(isAtPlace({ location: "email.body", span: space }, named, email)).toBe(false);
    const wide = { location: "email.subject" as const, span: { start: 0, end: 19 } };
    expect(isAtPlace(wide, named, email)).toBe(false);
  });

  it("are also the ones that were changed, where the checker points at others", () => {
    const pointsElsewhere = plant(
      [{ location: "email.body", span: words("attached"), quote: "attached" }],
      [reworded("It is quick to set up.")],
    );
    expect(isAtPlace(marked("It is quick"), pointsElsewhere, email)).toBe(true);
  });

  it("can be the subject", () => {
    const wrongCode = plant([
      { location: "email.subject", span: { start: 0, end: 19 }, quote: "[TWB-FY27] The list" },
    ]);
    const subject = (start: number, end: number): MarkPlace => ({
      location: "email.subject",
      span: { start, end },
    });
    expect(isAtPlace(subject(0, 19), wrongCode, email)).toBe(true);
    expect(isAtPlace(marked("Dear Ben,"), wrongCode, email)).toBe(false);
  });
});

describe("something missing in an email", () => {
  const noDisclaimer = plant([{ location: "email.body" }]);
  const noNotice = plant([{ location: "email.footer" }]);
  const noPhone = plant([
    { location: "email.signature", span: words("Lena Fischer\nAudit Intern"), quote: "" },
  ]);
  const noFile = plant(
    [{ location: "email.attachments", span: words("attached"), quote: "attached" }],
    [{ in: "attachments", was: "List.pdf", now: "" }],
  );
  const named = plant([{ location: "email.body", span: words("Northgate"), quote: "" }]);

  it.each([
    ["the message", noDisclaimer, ["email.body", "email.footer"]],
    ["the notice at the end", noNotice, ["email.footer"]],
    ["the signature", noPhone, ["email.footer"]],
    ["the attachment", noFile, ["email.attachments"]],
    ["nothing: words are wrong", named, []],
  ] as const)("in %s", (_, missingThing, found) => {
    const parts = ["email.body", "email.footer", "email.attachments"] as const;
    const hits = parts.filter((part) => isAtPlace(missing(part), missingThing, email));
    expect(hits).toEqual(found);
  });

  it("is also found where it announces itself", () => {
    expect(isAtPlace(marked("The list is attached."), noFile, email)).toBe(true);
    expect(isAtPlace(marked("Audit Intern"), noPhone, email)).toBe(true);
  });

  it("is found in a reworded text by marking any of its paragraph", () => {
    const softer = plant([{ location: "email.body" }], [reworded("may be subject to change")]);
    expect(isAtPlace(marked("Do not share them."), softer, email)).toBe(true);
    expect(isAtPlace(missing("email.body"), softer, email)).toBe(true);
    expect(isAtPlace(marked("The list is attached."), softer, email)).toBe(false);
    const wide = marked(BODY.slice(BODY.indexOf("These figures"), BODY.indexOf("Lena")));
    expect(isAtPlace(wide, softer, email)).toBe(false);
  });

  it("isn't found by marking other words when a text is gone", () => {
    const gone = plant(
      [{ location: "email.body" }],
      [{ in: "body", was: "A disclaimer.", now: "", span: { start: 40, end: 40 } }],
    );
    expect(isAtPlace(marked("The list is attached."), gone, email)).toBe(false);
  });
});

describe("cells of a workpaper", () => {
  const line = (row: number) => ({
    ...{ row, description: "x", source: "C-1", per_client: 1, per_audit: 1, difference: 0 },
    tick: "T",
  });
  const amounts = { per_client: 2, per_audit: 2, difference: 0, tick: "" };
  const content: WorkpaperContent = {
    header: { client: "", period_end: "", reference: "", title: "", objective: "" },
    signoff: { preparer: { initials: "", date: "" }, reviewer: { initials: "", date: "" } },
    lines: [line(10), line(11)],
    totals: { row: 12, ...amounts },
    trial_balance: { row: 13, reference: "B-1", amount: 2, tick: "" },
    unreconciled: { row: 14, amount: 0 },
    legend: [{ row: 17, symbol: "T", meaning: "Agreed" }],
    conclusion: { row: 20, text: "Fine." },
  };
  const sheet: ExerciseWork = { type: "workpaper", content };
  const cells = (...names: string[]): MarkPlace => ({
    location: "wp.lines",
    span: { cells: names },
  });
  const at = (location: Location, ...names: string[]) =>
    plant([{ location, span: { cells: names } }]);
  const changed = (cell: string): Change => ({ in: "cell", cell, was: 1, now: 2 });
  const EVERY = "ABCDEF"
    .split("")
    .flatMap((column) => Array.from({ length: 20 }, (_, i) => `${column}${i + 1}`));
  const found = (problem: Plant) =>
    EVERY.filter((cell) => isAtPlace(cells(cell), problem, sheet)).join(" ");

  it.each([
    ["an amount: any amount of its row", at("wp.lines", "E11"), "C11 D11 E11"],
    ["a source: only that cell", at("wp.lines", "B10"), "B10"],
    ["a tick mark: only that cell", at("wp.lines.tick", "F10"), "F10"],
    ["a total: any total", at("wp.totals", "C12"), "C12 D12 E12"],
    [
      "the trial balance: also the difference below it",
      at("wp.totals", "D12", "D13"),
      "C12 C13 D12 D13 D14 E12 E13",
    ],
    ["a sign-off: its whole row", at("wp.signoff.reviewer", "B7"), "A7 B7 C7"],
    ["a legend entry: both cells", at("wp.legend", "A17"), "A17 B17"],
    ["the conclusion", at("wp.conclusion", "A20"), "A20"],
  ])("%s", (_, problem, expected) => {
    expect(found(problem)).toBe(expected);
  });

  it("accept each of several places, and the cell that was changed", () => {
    const two = plant(
      [
        { location: "wp.lines", span: { cells: ["E10"] } },
        { location: "wp.lines", span: { cells: ["E11"] } },
      ],
      [changed("C10")],
    );
    expect(found(two)).toBe("C10 C11 D10 D11 E10 E11");
    expect(found(plant([], [changed("B6")]))).toBe("A6 B6 C6");
  });

  it("aren't found by marking many rows at once", () => {
    const problem = at("wp.lines", "E11");
    expect(isAtPlace(cells("A11", "E11"), problem, sheet)).toBe(true);
    expect(isAtPlace(cells("E10", "E11"), problem, sheet)).toBe(false);
    expect(isAtPlace(cells(...EVERY), problem, sheet)).toBe(false);
  });

  it("count a missing legend entry for a tick mark nobody explains", () => {
    const tick = at("wp.lines.tick", "F10");
    expect(isAtPlace(missing("wp.legend"), tick, sheet)).toBe(true);
    expect(isAtPlace(missing("wp.lines"), tick, sheet)).toBe(false);
    expect(isAtPlace(missing("wp.legend"), at("wp.lines", "E11"), sheet)).toBe(false);
  });
});

describe("the real drafts", () => {
  const drafts = exerciseIds().map((id) => ({
    id,
    work: draftOf(id)?.work as ExerciseWork,
    plants: answerOf(id)?.reveal() ?? [],
  }));

  const realProblem = (id: string, rule: string) => {
    const draft = drafts.find((one) => one.id === id);
    const problem = draft?.plants.find((one) => one.rule === rule);
    if (!draft || !problem) throw new Error(`no ${rule} in ${id}`);
    return { problem, work: draft.work };
  };

  it("let every planted problem be found where it was planted", () => {
    for (const { id, work, plants } of drafts) {
      for (const one of plants) {
        for (const { location, span } of [...one.places, ...one.accept]) {
          const mark = { location, span: span ?? null };
          expect(isAtPlace(mark, one, work), `${id} ${one.rule}`).toBe(true);
        }
      }
    }
  });

  it.each([
    ["XE09", "COMM-DIS-01", "an amount that needs the missing disclaimer", "€7,900"],
    ["XE09", "COMM-DIS-01", "the sum of these amounts", "€16,400"],
  ])("%s, %s: accept %s", (id, rule, _, text) => {
    const { problem, work } = realProblem(id, rule);
    if (work.type !== "email") throw new Error("not an email");
    const start = work.content.body.indexOf(text);
    const mark: MarkPlace = {
      location: "email.body",
      span: { start, end: start + text.length },
    };
    expect(isAtPlace(mark, problem, work)).toBe(true);
  });

  it("accept that a date, or a source, is missing", () => {
    const date = realProblem("XE12", "COMM-STR-02");
    expect(isAtPlace(missing("email.body"), date.problem, date.work)).toBe(true);
    expect(isAtPlace(missing("email.attachments"), date.problem, date.work)).toBe(false);
    const source = realProblem("XW03", "WP-REF-03");
    expect(isAtPlace(missing("wp.lines"), source.problem, source.work)).toBe(true);
    expect(isAtPlace(missing("wp.legend"), source.problem, source.work)).toBe(false);
  });

  it("accept the exception in XW06 that the conclusion skips, but no other line", () => {
    const { problem, work } = realProblem("XW06", "WP-CONC-03");
    const at = (cell: string): MarkPlace => ({ location: "wp.lines", span: { cells: [cell] } });
    for (const cell of ["A27", "E12", "F12", "D17"]) {
      expect(isAtPlace(at(cell), problem, work), cell).toBe(true);
    }
    expect(isAtPlace(at("E11"), problem, work)).toBe(false);
  });

  it("give one mark over everything nothing at all", () => {
    for (const { id, work, plants } of drafts) {
      if (work.type !== "email") continue;
      const all: MarkPlace = {
        location: "email.body",
        span: { start: 0, end: work.content.body.length },
      };
      expect(plants.filter((one) => isAtPlace(all, one, work)).length, id).toBe(0);
    }
  });

  it("accept the wrong amount in XW01 as well as the difference beside it", () => {
    const draft = drafts.find(({ id }) => id === "XW01");
    const [problem] = draft?.plants ?? [];
    if (!draft || !problem) throw new Error("no XW01");
    for (const cell of ["C11", "E11", "C14", "E14"]) {
      const mark: MarkPlace = { location: "wp.lines", span: { cells: [cell] } };
      expect(isAtPlace(mark, problem, draft.work), cell).toBe(true);
    }
    const other: MarkPlace = { location: "wp.lines", span: { cells: ["C12"] } };
    expect(isAtPlace(other, problem, draft.work)).toBe(false);
  });
});
