/** Word for word as in "What each number says" of docs/design/skill-model.md. */
import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import {
  type Estimate,
  explainCoaching,
  explainEstimate,
  explainFinishedMonth,
  explainLasting,
  sayMonth,
  sayNumbers,
} from "./sentences";

const MEASURED = "Measured before Groundwork's help. Other tools may have been used.";
const NO_TREND: Estimate["trend"] = { label: "no_clear_change", now: null, before: null };
const period = (from: string, to: string, problems: number, opportunities: number) => ({
  ...{ from, to, problems, opportunities },
  rate: problems / opportunities,
});
/** The worked example's November, but for what the test changes. */
const explain = (over: Partial<Estimate> = {}) =>
  explainEstimate(i18n.t, {
    skill: { id: "comm.disclaimers", area: "Communication", name: "Disclaimers and assurance" },
    ...{ opportunities: 20, problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
    ...{ label: "early_signal", trend: NO_TREND, months: [] },
    ...over,
  });
const trend = (label: Estimate["trend"]["label"], before: ReturnType<typeof period> | null) =>
  explain({ trend: { label, before, now: before && period("2026-11", "2026-11", 3, 20) } })
    .sentences[2];

describe("explainEstimate", () => {
  it("the worked example", () => {
    const october = period("2026-10", "2026-10", 10, 20);
    const now = period("2026-11", "2026-11", 3, 20);
    expect(explain({ trend: { label: "improving", before: october, now } })).toEqual({
      label: "Early signal",
      sentences: [
        "On first drafts, 3 of 20 checks for Disclaimers and assurance found a problem (15%). Likely between 6% and 32%.",
        "Early signal: more checks are needed to say how strong this is.",
        "Improving: down from 50% in October.",
        MEASURED,
      ],
    });
  });

  it.each([
    [0, "No checks so far; a rate is shown from 5."],
    [1, "Only 1 check so far; a rate is shown from 5."],
    [3, "Only 3 checks so far; a rate is shown from 5."],
  ])("with %i checks says only that", (opportunities, sentence) => {
    const none = { problems: 0, rate: null, range: null, label: "not_enough_evidence" } as const;
    expect(explain({ ...none, opportunities })).toEqual({
      label: "Not enough evidence yet",
      sentences: [sentence],
    });
  });

  it.each([
    ["strong_or_developing", "Strong or Developing"],
    ["developing_or_needs_work", "Developing or Needs work"],
  ] as const)("%s names both bands", (label, name) => {
    const said = explain({ label });
    expect(said.label).toBe(name);
    expect(said.sentences[1]).toBe(`${name}: more checks will narrow this down.`);
  });

  it.each([
    ["strong", "Strong"],
    ["developing", "Developing"],
    ["needs_work", "Needs work"],
  ] as const)("%s needs no sentence of its own", (label, name) => {
    const said = explain({ label });
    expect(said.label).toBe(name);
    expect(said.sentences.slice(1)).toEqual(["No clear change yet.", MEASURED]);
  });

  it("says what the trend is compared with", () => {
    expect(trend("slipping", period("2026-10", "2026-10", 1, 20))).toBe(
      "Slipping: up from 5% in October.",
    );
    expect(trend("improving", period("2026-11", "2027-01", 10, 20))).toBe(
      "Improving: down from 50% in November to January.",
    );
    expect(trend("no_clear_change", period("2026-10", "2026-10", 5, 20))).toBe(
      "No clear change yet.",
    );
    expect(trend("not_enough_evidence", null)).toBe("Trend: not enough evidence yet.");
  });

  it.each([
    ["improving", "Improving"],
    ["slipping", "Slipping"],
  ] as const)(
    "doesn't call a trend unclear when only its periods are missing: %s",
    (label, name) => {
      expect(trend(label, null)).toBe(
        `${name}: this is how it was recorded with this month's numbers. The monthly counts shown here don't lead to it exactly, so there is no earlier rate to name.`,
      );
    },
  );

  it("rounds a half up", () => {
    const [rate] = explain({ problems: 29, opportunities: 200, rate: 0.145 }).sentences;
    expect(rate).toContain("(15%)");
  });
});

describe("explainCoaching", () => {
  it.each([
    [6, 8, "You fixed 6 of 8 problems yourself."],
    [2, 3, "You fixed 2 of 3 problems yourself."],
    [1, 1, "You fixed 1 of 1 problem yourself."],
    [0, 0, null],
  ])("%i of %i", (fixedYourself, closed, sentence) => {
    expect(explainCoaching(i18n.t, { fixedYourself, closed })).toBe(sentence);
  });
});

describe("explainLasting", () => {
  it("has the counts before and since, with the days", () => {
    const one = {
      rule: { id: "COMM-DIS-01", title: "Draft figures carry the draft disclaimer" },
      ...{ since: "2026-10-12", latest: "2026-12-03" },
      before: { opportunities: 10, problems: 4 },
      after: { opportunities: 12, problems: 0 },
    };
    expect(explainLasting(i18n.t, one)).toEqual([
      "Before your latest problem with it: 4 of 10 first drafts had one.",
      "Since that was coached on 12 October: none of 12, the latest on 3 December.",
    ]);
  });
});

describe("sayNumbers", () => {
  const november = { opportunities: 20, problems: 3, range: { low: 0.0599, high: 0.3239 } };
  it.each([
    [november, "3 of 20 checks found a problem (15%), likely between 6% and 32%"],
    [{ opportunities: 4, problems: 4, range: null }, "4 checks, too few for a rate"],
    [{ opportunities: 1, problems: 0, range: null }, "1 check, too few for a rate"],
    [{ opportunities: 0, problems: 0, range: null }, "No checks"],
  ])("%o", (numbers, text) => expect(sayNumbers(i18n.t, numbers)).toBe(text));
});

describe("a finished month", () => {
  const month = (over: Partial<Estimate>) =>
    explainFinishedMonth(i18n.t, {
      skill: { id: "comm.tone", area: "Communication", name: "Professional tone" },
      ...{ opportunities: 0, problems: 0, rate: null, range: null, months: [] },
      ...{ label: "not_enough_evidence", trend: { ...NO_TREND, label: "not_enough_evidence" } },
      ...over,
    });

  it("is over, so its few checks aren't called the ones so far", () => {
    expect(month({}).sentences).toEqual(["No checks"]);
    expect(month({ opportunities: 3 }).sentences).toEqual(["3 checks, too few for a rate"]);
  });

  it("still names a trend that rests on three months", () => {
    const [before, now] = [
      period("2026-06", "2026-08", 10, 20),
      period("2026-09", "2026-11", 3, 20),
    ];
    const said = month({ opportunities: 3, trend: { label: "improving", before, now } });
    expect(said.sentences).toEqual([
      "3 checks, too few for a rate",
      "Improving: down from 50% in June to August.",
    ]);
  });

  it("with a rate says what the live number says", () => {
    const over: Partial<Estimate> = {
      ...{ opportunities: 20, problems: 3, rate: 0.15, range: { low: 0.0599, high: 0.3239 } },
      ...{ label: "early_signal", trend: NO_TREND },
    };
    const { skill } = { skill: { id: "a", area: "b", name: "Professional tone" } };
    expect(month({ ...over, skill })).toEqual(explain({ ...over, skill }));
  });
});

describe("sayMonth", () => {
  const none = { month: "2026-06", opportunities: 0, problems: 0, rate: null, range: null };
  it("tells a month without checks from one that was never recorded", () => {
    expect(sayMonth(i18n.t, none, ["2026-06"])).toBe("No checks");
    expect(sayMonth(i18n.t, none, ["2026-07"])).toBe("Not recorded");
    // The live page has no recorded months.
    expect(sayMonth(i18n.t, none)).toBe("No checks");
  });
});
