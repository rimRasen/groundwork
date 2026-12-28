/** The admin's form for the firm's words, to and from what the API stores (M17.6). */
import { OUR_SETTINGS, type SheetSettings, SheetSettingsSchema } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { OTHER_WORDS } from "../work/other-sheet";
import { changedSections, formOf, settingsIn, type WordsForm } from "./words-form";

const OTHER: SheetSettings = SheetSettingsSchema.parse({
  words: OTHER_WORDS,
  required: ["conclusion", "source"],
  marks: {
    known: [
      { symbol: "GL", meaning: "Agreed to the general ledger" },
      { symbol: "N", meaning: "See Follow-up" },
    ],
    exceptions: ["N"],
  },
});
const settingsOf = (change: (form: WordsForm) => void, from = OTHER) => {
  const form = formOf(from);
  change(form);
  return settingsIn(form);
};
const problemsOf = (change: (form: WordsForm) => void, from = OTHER) => {
  const result = settingsOf(change, from);
  return "problems" in result ? result.problems : [];
};

describe("the form", () => {
  it.each([
    ["our template", OUR_SETTINGS],
    ["another firm", OTHER],
  ])("loses nothing of %s", (_, settings) => {
    expect(settingsIn(formOf(settings))).toEqual({ settings });
  });

  it("takes each line as a word, and leaves out a part without one", () => {
    const result = settingsOf((form) => {
      form.words.client = " Client \n\nCustomer";
      form.words.objective = "  ";
    });
    expect(result).toMatchObject({
      settings: { words: { parts: { client: ["Client", "Customer"] } } },
    });
    expect("settings" in result && result.settings.words.parts).not.toHaveProperty("objective");
  });

  it("names a new part of the firm's own by its word, and keeps the names of the others", () => {
    const result = settingsOf((form) => {
      const [first] = form.own;
      if (first) first.words = "Items tested";
      form.own.push({ name: "", kind: "parts", words: "Work done" });
      form.own.push({ name: "", kind: "parts", words: "Lines" });
      form.own.push({ name: "", kind: "columns", words: "№" });
      form.own.push({ name: "", kind: "columns", words: "" });
    });
    expect(result).toMatchObject({
      settings: {
        words: {
          others: {
            parts: { sample_size: ["Items tested"], work_done: ["Work done"], lines_2: ["Lines"] },
            columns: { follow_up: ["Follow-up"], own: ["№"] },
          },
        },
      },
    });
  });

  it("can leave dates and the difference open, so that the reader asks", () => {
    const result = settingsOf((form) => {
      form.dates = "";
      form.difference = "";
    });
    expect("settings" in result && result.settings.words).not.toHaveProperty("dates");
  });
});

describe("what the form refuses", () => {
  it("is a sheet that nobody could read", () => {
    expect(
      problemsOf((form) => {
        form.words.totals = "";
        form.words.description = "";
        form.words.per_client = "";
        form.words.per_audit = "";
      }),
    ).toEqual([
      { field: "words.totals", why: "needed" },
      { field: "words.description", why: "needed" },
      { field: "words.per_client", why: "neededAmount" },
    ]);
  });

  it("is a word for two parts, however it is written", () => {
    expect(
      problemsOf((form) => {
        form.words.title = "CLIENT:";
      }),
    ).toEqual([{ field: "words.title", why: "sameWord", word: "CLIENT:" }]);
    // The table's headers are apart from the labels around it.
    expect(
      problemsOf((form) => {
        form.words.title = "Item";
      }),
    ).toEqual([]);
  });

  it("is a part that has to be there and has no word", () => {
    const change = (form: WordsForm) => {
      form.words.conclusion = "";
    };
    expect(problemsOf(change)).toEqual([{ field: "words.conclusion", why: "requiredWord" }]);
  });

  it("is a mark that is there twice, is two words, or has only a meaning", () => {
    expect(
      problemsOf((form) => {
        form.marks.push({ symbol: "GL", meaning: "", isException: false });
        form.marks.push({ symbol: "see note", meaning: "", isException: false });
        form.marks.push({ symbol: "", meaning: "Agreed", isException: false });
      }),
    ).toEqual([
      { field: "marks.2", why: "sameMark" },
      { field: "marks.3", why: "badMark" },
      { field: "marks.4", why: "badMark" },
    ]);
    const none = (form: WordsForm) => {
      form.marks = [];
    };
    expect(problemsOf(none)).toEqual([{ field: "marks", why: "noMarks" }]);
  });
});

it("says which sections somebody else changed", () => {
  const next = formOf(OTHER);
  next.words.tick = "Ref";
  next.dates = "day.month.year";
  expect(changedSections(formOf(OTHER), next)).toEqual(["columns", "dates"]);
  expect(changedSections(formOf(OTHER), formOf(OTHER))).toEqual([]);
});
