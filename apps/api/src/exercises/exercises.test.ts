/** How a planted draft and its answer are made (M15.1). The drafts themselves are checked in
 * test/exercises.test.ts. */
import { describe, expect, it } from "vitest";
import { answerOf, draftOf, exerciseIds } from "./exercises.js";
import { ExerciseFile } from "./file.js";
import { applyPlants } from "./plant.js";

const email = (plants: unknown[]) =>
  ExerciseFile.parse({
    id: "XE99",
    type: "email",
    note: "For this test only.",
    engagement: "TWB-FY26",
    from: "LF",
    clean: {
      to: { type: "client", client: "TWB", name: "Ben Clarke" },
      subject: "[TWB-FY26] Ledger",
      body: "Dear Ben,\nThe list is attached. Your team made the list.",
      attachments: ["List.pdf"],
    },
    plants,
  });

const rows = [
  ["Client", "Tidewater Bakeries Ltd"],
  ["Period end", "31.12.2026"],
  ["Workpaper ref", "C-3"],
  ["Title", "Petty cash"],
  ["Objective", "To confirm petty cash."],
  ["Prepared by", "LF", "08.01.2027"],
  ["Reviewed by"],
  [],
  ["Description", "Source ref", "Per client", "Per audit", "Difference", "Tick"],
  ["Cash box", "C-3", 100, 100, 0, "T"],
  ["Total", "", 100, 100, 0],
  ["Per trial balance", "B-1", "", 100],
  ["Unreconciled difference", "", "", 0],
  [],
  ["Tick mark legend"],
  ["T", "Agreed to the trial balance"],
  [],
  ["Conclusion"],
  ["Petty cash of €100 exists. It was counted."],
];
const workpaper = (plants: unknown[]) =>
  ExerciseFile.parse({
    id: "XW99",
    type: "workpaper",
    note: "For this test only.",
    engagement: "TWB-FY26",
    clean: rows,
    plants,
  });

const about = { subtlety: "subtle", consequence: "The client would be misled by this." };
const names = {
  rule: "COMM-CONF-02",
  ...about,
  changes: [{ in: "body", find: "Your team made", put: "Northgate Logistics made" }],
  places: [{ location: "email.body", words: "Northgate Logistics" }],
};

describe("planting problems in an email", () => {
  it("changes the text and says where the words are", () => {
    const { work, plants } = applyPlants(email([names]));
    const body = "Dear Ben,\nThe list is attached. Northgate Logistics made the list.";
    expect(work).toMatchObject({ type: "email", content: { body } });
    const start = body.indexOf("Northgate");
    const [place] = plants[0]?.places ?? [];
    expect(place).toEqual({
      location: "email.body",
      span: { start, end: start + "Northgate Logistics".length },
      quote: "Northgate Logistics",
    });
  });

  it("measures places in the finished text, after every change", () => {
    const longer = {
      ...names,
      rule: "COMM-TONE-02",
      changes: [{ in: "body", find: "Dear Ben,", put: "Dear Ben,\nFYI, all is new here." }],
      places: [{ location: "email.body", words: "FYI" }],
    };
    const { work, plants } = applyPlants(email([names, longer]));
    if (work.type !== "email") throw new Error("not an email");
    for (const { span, quote } of plants.flatMap((plant) => plant.places)) {
      if (!span || !("start" in span)) throw new Error("no span");
      expect(work.content.body.slice(span.start, span.end)).toBe(quote);
    }
  });

  it("says what was changed, and where that stands after every change", () => {
    const earlier = {
      ...names,
      rule: "COMM-TONE-02",
      changes: [{ in: "body", find: "The list is attached.", put: "FYI, the list is attached." }],
      places: [{ location: "email.body", words: "FYI" }],
    };
    const { work, plants } = applyPlants(email([names, earlier]));
    if (work.type !== "email") throw new Error("not an email");
    const [change] = plants[0]?.changes ?? [];
    if (change?.in !== "body") throw new Error("no change");
    expect(change).toMatchObject({ was: "Your team made", now: "Northgate Logistics made" });
    expect(work.content.body.slice(change.span.start, change.span.end)).toBe(change.now);
  });

  it("refuses two changes of the same words", () => {
    const again = {
      ...names,
      rule: "COMM-TONE-02",
      changes: [{ in: "body", find: "Logistics made", put: "Logistics wrote" }],
      places: [{ location: "email.body", words: "wrote" }],
    };
    expect(() => applyPlants(email([names, again]))).toThrow("two changes");
  });

  it("can take an attachment away", () => {
    const { work } = applyPlants(
      email([
        {
          rule: "COMM-STR-04",
          ...about,
          changes: [{ detach: "List.pdf" }],
          places: [{ location: "email.attachments", words: "attached" }],
        },
      ]),
    );
    expect(work.content).toMatchObject({ attachments: [] });
  });

  it("has no words to show when something is missing", () => {
    const missing = { ...names, places: [{ location: "email.footer" }] };
    expect(applyPlants(email([missing])).plants[0]?.places).toEqual([{ location: "email.footer" }]);
  });

  it.each([
    ["text that isn't there", [{ in: "body", find: "Dear Rachel", put: "Hi" }]],
    ["text that is there twice", [{ in: "body", find: "list", put: "file" }]],
    ["a file that isn't attached", [{ detach: "Other.pdf" }]],
  ])("refuses to change %s", (_, changes) => {
    expect(() => applyPlants(email([{ ...names, changes }]))).toThrow("XE99");
  });

  it("refuses an answer that points at no exact place", () => {
    const places = [{ location: "email.body", words: "list" }];
    expect(() => applyPlants(email([{ ...names, places }]))).toThrow("XE99");
  });
});

describe("planting problems in a workpaper", () => {
  const wrongTotal = {
    rule: "WP-ACC-01",
    ...about,
    changes: [{ cell: "C11", from: 100, to: 110 }],
    places: [{ location: "wp.totals", cells: ["C11"] }],
  };

  it("changes the cells and names them", () => {
    const { work, plants } = applyPlants(workpaper([wrongTotal]));
    expect(work.content).toMatchObject({ totals: { per_client: 110, per_audit: 100 } });
    expect(plants[0]?.places).toEqual([{ location: "wp.totals", span: { cells: ["C11"] } }]);
  });

  it("says what each changed cell held before", () => {
    const { plants } = applyPlants(workpaper([wrongTotal]));
    expect(plants[0]?.changes).toEqual([{ in: "cell", cell: "C11", was: 100, now: 110 }]);
  });

  it("can change part of a text, and fill an empty cell", () => {
    const { work } = applyPlants(
      workpaper([
        {
          ...wrongTotal,
          changes: [
            { cell: "A19", find: " It was counted.", put: "" },
            { cell: "B7", from: "", to: "LF" },
          ],
        },
      ]),
    );
    expect(work.content).toMatchObject({
      conclusion: { text: "Petty cash of €100 exists." },
      signoff: { reviewer: { initials: "LF" } },
    });
  });

  it("refuses to change a cell that holds something else", () => {
    const changes = [{ cell: "C11", from: 99, to: 110 }];
    expect(() => applyPlants(workpaper([{ ...wrongTotal, changes }]))).toThrow("XW99");
  });

  it("refuses words that the cell doesn't hold", () => {
    const places = [{ location: "wp.lines", cells: ["B10"], words: "C-7" }];
    expect(() => applyPlants(workpaper([{ ...wrongTotal, places }]))).toThrow("XW99");
  });
});

describe("what the junior may see", () => {
  it("is the draft, labelled as an exercise, and nothing about the answer", () => {
    for (const id of exerciseIds()) {
      const draft = draftOf(id);
      expect(Object.keys(draft ?? {}).sort()).toEqual(["engagement", "id", "type", "work"]);
      expect(Object.keys(draft?.work ?? {}).sort()).toEqual(["content", "type"]);
      expect(draft?.type).toBe("exercise");
    }
  });

  it("gives the answer only when asked for it by name", () => {
    expect(answerOf("XE01")?.reveal().length).toBeGreaterThan(0);
  });

  it("never turns an answer into JSON by accident", () => {
    const answer = answerOf("XE01");
    expect(answer).toBeDefined();
    expect(() => JSON.stringify({ draft: draftOf("XE01"), answer })).toThrow("answer");
    // Spreading or logging it shows nothing either.
    expect({ ...answer }).toEqual({});
  });

  it("knows no other ids", () => {
    for (const id of ["XE00", "E01", "../firm/playbook", ""]) {
      expect(draftOf(id)).toBeUndefined();
      expect(answerOf(id)).toBeUndefined();
    }
  });
});
