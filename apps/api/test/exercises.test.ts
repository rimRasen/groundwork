/**
 * The AI drafts with known problems (data/exercises, M15.1): the checker finds every planted
 * problem at its place and nothing else, and nothing at all before the problems were planted.
 * And drafts stay apart from real work.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { type Problem, ruleApplies, runRule } from "@groundwork/core";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAiClientFromSettings } from "../src/ai/client.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { judge } from "../src/checker/judge.js";
import { locate, materialOf } from "../src/checker/material.js";
import { workItems } from "../src/db/schema.js";
import { draftOf, exerciseIds } from "../src/exercises/exercises.js";
import { ExerciseFile } from "../src/exercises/file.js";
import { loadRegister } from "../src/firm/register.js";
import {
  LabelledEmail,
  LabelledWorkpaper,
  loadLabelledEmails,
  loadLabelledWorkpapers,
} from "../src/labelled/format.js";
import { playbook, register } from "../src/labelled/work.js";
import { exerciseCases, exerciseFiles } from "./exercise-cases.js";
import { createTestFirm } from "./firm.js";

const rules = new Map(playbook.rules.map((rule) => [rule.id, rule]));
const isJudged = (id: string) => rules.get(id)?.check.type === "ai_judged";

describe("the set", () => {
  const plants = exerciseCases.flatMap((one) => one.plants);

  it("has both kinds of work, and nothing wrong in at least a quarter of each", () => {
    for (const [type, atLeast] of [
      ["email", 12],
      ["workpaper", 8],
    ] as const) {
      const files = exerciseFiles.filter((file) => file.type === type);
      expect(files.length).toBeGreaterThanOrEqual(atLeast);
      const fine = files.filter((file) => file.plants.length === 0);
      expect(fine.length).toBeGreaterThanOrEqual(files.length / 4);
    }
  });

  it("has one, two and three problems, obvious and subtle ones, mostly checked by code", () => {
    expect(new Set(exerciseFiles.map((file) => file.plants.length))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(plants.map((plant) => plant.subtlety))).toEqual(new Set(["obvious", "subtle"]));
    expect(plants.filter((plant) => isJudged(plant.rule)).length).toBeLessThan(plants.length / 3);
  });

  it("names each rule once per draft, so a problem and its rule are the same thing", () => {
    for (const file of exerciseFiles) {
      const broken = file.plants.map((plant) => plant.rule);
      expect(new Set(broken).size, file.id).toBe(broken.length);
      for (const id of broken) expect(rules.get(id)?.applies_to, file.id).toBe(file.type);
    }
  });
});

// --- The checker agrees --------------------------------------------------------------------

describe("the rules checked by code", () => {
  it.each(exerciseCases)("find exactly what was planted: $name", ({ work, plants }) => {
    const found: Record<string, Problem[]> = {};
    for (const rule of playbook.rules) {
      if (rule.applies_to !== work.type || rule.check.type !== "deterministic") continue;
      const outcome = runRule(rule, work);
      // It would count as not checked, and a draft must be checked completely.
      expect(outcome.kind, rule.id).not.toBe("unsupported");
      if (outcome.kind === "applied" && outcome.problems.length > 0) {
        found[rule.id] = outcome.problems;
      }
    }
    const planted = plants.filter((plant) => !isJudged(plant.rule));
    expect(found).toEqual(Object.fromEntries(planted.map((plant) => [plant.rule, plant.places])));
  });
});

const overlap = (a: Problem, b: Problem) => {
  if (a.location !== b.location || !a.span || !b.span) return false;
  if ("start" in a.span && "start" in b.span) {
    return a.span.start < b.span.end && b.span.start < a.span.end;
  }
  if (!("cells" in a.span) || !("cells" in b.span)) return false;
  const cells = b.span.cells;
  return a.span.cells.some((cell) => cells.includes(cell));
};

describe("the rules a model judges", () => {
  // Needs no answer: if the model quotes the planted words, they are found at their place.
  it("apply to every draft with such a problem, and the place can be found from its words", () => {
    for (const { name, work, plants } of exerciseCases) {
      for (const { rule: id, places } of plants.filter((plant) => isJudged(plant.rule))) {
        // Also for a rule that is off: an admin can switch it on.
        const rule = rules.get(id);
        expect(rule && ruleApplies(rule, work), `${name} ${id}`).toBe(true);
        const [place] = places;
        if (!rule || !place) continue;
        expect(places, `${name} ${id}`).toHaveLength(1);
        expect(locate(materialOf(work), place.quote ?? "", rule.location)).toEqual(place);
      }
    }
  });

  // Saved answers only, whatever the environment says. Record them with `record:exercises`.
  const ai = createAiClientFromSettings(loadAiSettings({ LLM_MODE: "replay" }));
  it.each(exerciseCases)("find exactly what was planted: $name", async (one) => {
    const { work, plants, judgedRules } = one;
    const judgments = await Promise.all(
      judgedRules.map(async (rule) => ({ id: rule.id, judgment: await judge(ai, rule, work) })),
    );
    for (const { id, judgment } of judgments) {
      const place = plants.find((plant) => plant.rule === id)?.places[0];
      if (!place) {
        // With what the model said, so that a failure explains itself.
        const fine = judgment.kind === "followed" || judgment.kind === "not_applicable";
        expect(fine, `${id} ${JSON.stringify(judgment)}`).toBe(true);
        continue;
      }
      expect(judgment, id).toMatchObject({ kind: "broken", finding: { kind: "problem" } });
      if (judgment.kind !== "broken") continue;
      expect(overlap(judgment.finding, place), `${id} ${judgment.finding.quote}`).toBe(true);
    }
  });
});

// --- Apart from real work ------------------------------------------------------------------

/**
 * What this covers: only the code for reviewing drafts uses them, it has its own tables, and a
 * whole draft sent as work is refused. What it can't cover: a person typing a draft's text into a
 * new email. That text is then theirs, like any other.
 */
describe("drafts and real work", () => {
  const firm = createTestFirm("exercises");
  beforeAll(async () => {
    await firm.setUp();
    await loadRegister(firm.owner.db, firm.organizationId, register);
  });
  afterAll(() => firm.tearDown());

  const api = fileURLToPath(new URL("..", import.meta.url));
  const code = ["src", "scripts"].flatMap((folder) =>
    readdirSync(join(api, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => {
        const path = join(api, folder, name);
        return {
          path: relative(api, path).replaceAll("\\", "/"),
          text: readFileSync(path, "utf8"),
        };
      }),
  );
  const isExerciseCode = (path: string) => path.startsWith("src/exercises/");

  /** Reviewing the drafts (M15.2): the only part of the app that may use them. */
  const isReviewCode = (path: string) => path.startsWith("src/draft-reviews/");

  it("are used by the reviews of drafts only", () => {
    const users = code
      .filter(({ path, text }) => !isExerciseCode(path) && /exercises\/|exercise-cases/.test(text))
      .map(({ path }) => path)
      .sort();
    expect(users).toEqual([
      "scripts/record-exercises.ts",
      "src/draft-reviews/match.ts",
      "src/draft-reviews/places.ts",
      "src/draft-reviews/reviews.ts",
      "src/draft-reviews/routes.ts",
      "src/draft-reviews/view.ts",
    ]);
  });

  it("have reviews in tables of their own, which no other code uses", () => {
    const users = code
      .filter(({ path, text }) => !isReviewCode(path) && /draft_?review/i.test(text))
      .map(({ path }) => path)
      .sort();
    expect(users).toEqual(["src/app.ts", "src/db/schema.ts"]);
    const app = code.find(({ path }) => path === "src/app.ts")?.text ?? "";
    expect(app.match(/draft-?reviews?\w*/gi)).toHaveLength(3);
  });

  it("are reviewed by code that can't write work, checks, evidence or snapshots", () => {
    const reviewCode = code.filter(({ path }) => isReviewCode(path));
    const text = reviewCode.map((file) => file.text).join("\n");
    const imports = [...text.matchAll(/from "(\.[^"]+)"/g)].map((match) => match[1] ?? "");
    const allowed = [
      ...["../auth/auth.js", "../db/client.js", "../db/request.js", "../db/schema.js"],
      ...["../errors.js", "../exercises/exercises.js", "../exercises/plant.js", "../http.js"],
      ...["../mentor/hints.js", "../mentor/place.js", "../mentor/words.js"],
      "../playbook/playbook.js",
    ];
    // The numbers about reviewing (M15.3) read the junior's own evidence, with two names only.
    const evidence = reviewCode.flatMap(({ path, text }) =>
      [...text.matchAll(/import [^;]*"..\/evidence\/[^;]*;/g)].map(([line]) => [path, line]),
    );
    expect(evidence).toEqual([
      [
        "src/draft-reviews/judgment.ts",
        'import { countOwnRules, LIVE_DAYS } from "../evidence/progress.js";',
      ],
    ]);
    const outside = imports.filter(
      (name) => name.startsWith("../") && name !== "../evidence/progress.js",
    );
    expect(outside.filter((name) => !allowed.includes(name))).toEqual([]);
    // Of the schema, only their own tables and the playbook's names.
    const fromSchema = [...text.matchAll(/import (?:type )?\{([^}]*)\} from "..\/db\/schema.js"/g)]
      .flatMap((match) => (match[1] ?? "").split(","))
      .map((name) => name.trim())
      .filter(Boolean);
    expect([...new Set(fromSchema)].sort()).toEqual([
      ...["certainty", "draftDecision", "draftReviewMarks", "draftReviewProblems"],
      ...["draftReviews", "playbookDocuments"],
    ]);
    // The answer is asked for in one file, twice: which drafts to offer, and after finishing.
    const asking = reviewCode.filter((file) => file.text.includes("reveal()"));
    expect(asking.map(({ path }) => path)).toEqual(["src/draft-reviews/reviews.ts"]);
    expect(text.match(/\.reveal\(\)/g)).toHaveLength(2);
  });

  it("give numbers to the junior's own page only: no other code asks for them", () => {
    const users = code
      .filter(({ text }) => /\b(myJudgment|judgmentOf|spottingOf|countOwnRules)\b/.test(text))
      .map(({ path }) => path)
      .sort();
    expect(users).toEqual([
      "src/draft-reviews/judgment.ts",
      "src/draft-reviews/routes.ts",
      "src/evidence/progress.ts",
    ]);
  });

  it("are made by code that can't reach the database", () => {
    const imports = code
      .filter(({ path }) => isExerciseCode(path))
      .flatMap(({ text }) => [...text.matchAll(/from "([^"]+)"/g)].map((match) => match[1]));
    const allowed = [/^node:(fs|path|url)$/, /^(yaml|zod|@groundwork\/core)$/, /^\.\/[\w-]+\.js$/];
    expect(imports.filter((name) => !allowed.some((ok) => ok.test(name ?? "")))).toEqual([]);
  });

  it("are refused when one is sent as work", async () => {
    const emails = exerciseIds().filter((id) => draftOf(id)?.work.type === "email");
    for (const id of emails) {
      const draft = draftOf(id);
      // Even with its content where an email has it: the label alone is enough.
      for (const sent of [draft, { ...draft, content: draft?.work.content }]) {
        const res = await firm.call("junior", "POST", "/work-items", sent);
        expect(res.status, id).toBe(422);
      }
    }
    const [stored] = await firm.owner.db
      .select({ items: count() })
      .from(workItems)
      .where(eq(workItems.organizationId, firm.organizationId));
    expect(stored?.items).toBe(0);
  });

  it("can't be taken for labelled items, nor labelled items for drafts", () => {
    for (const file of exerciseFiles) {
      expect(LabelledEmail.safeParse(file).success, file.id).toBe(false);
      expect(LabelledWorkpaper.safeParse(file).success, file.id).toBe(false);
    }
    const labelled = [...loadLabelledEmails(), ...loadLabelledWorkpapers()];
    for (const item of labelled) expect(ExerciseFile.safeParse(item).success, item.id).toBe(false);
    const texts = new Set(loadLabelledEmails().map((email) => email.body));
    for (const { name, work } of exerciseCases) {
      if (work.type === "email") expect(texts.has(work.content.body), name).toBe(false);
    }
  });
});
