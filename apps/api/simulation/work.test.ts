/** The simulated work breaks exactly the rules it is meant to, for the real checks. */
import { ruleApplies, runRule, type Work, WorkpaperContentSchema } from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { judge } from "../src/checker/judge.js";
import { playbook } from "../src/labelled/work.js";
import { scriptedAi } from "./judge.js";
import { brokenRules, type ItemPlan, planItems } from "./plan.js";
import { PROFILES, type Profile } from "./profiles.js";
import { writeEmail, writeWorkpaper } from "./work.js";

const ai = scriptedAi(playbook);
const WRITTEN = new Date("2026-11-05T09:00:00Z");
const INDEX = ["A-1", "A-2", "B-1", "C-1", "C-2", "C-3", "D-1", "D-2", "D-3", "E-1", "E-2", "F-1"];

function workOf({ work }: ItemPlan, { name, initials }: Profile, broken: Set<string>): Work {
  if (work.type === "email") {
    const recipientClient = {
      TWB: "Tidewater Bakeries Ltd",
      NGL: "Northgate Logistics SA",
      LPG: "Lumen Pharmacy Group",
    }[work.client];
    return {
      type: "email",
      content: writeEmail(work, name, WRITTEN, broken),
      context: { sender: name, recipientClient, auditReportSigned: false },
    };
  }
  return {
    type: "workpaper",
    content: writeWorkpaper(work, initials, WRITTEN, broken),
    context: { engagementIndex: [...INDEX, "F-2"], staffInitials: PROFILES.map((p) => p.initials) },
  };
}

/** Every rule that is on and applies, and whether the work breaks it. */
async function check(work: Work) {
  const found: Record<string, boolean> = {};
  for (const rule of playbook.rules) {
    if (!rule.enabled) continue;
    if (rule.check.type === "ai_judged") {
      if (!ruleApplies(rule, work)) continue;
      const { kind } = await judge(ai, rule, work);
      if (kind !== "not_applicable") found[rule.id] = kind !== "followed";
      continue;
    }
    const outcome = runRule(rule, work);
    if (outcome.kind === "applied") found[rule.id] = outcome.problems.length > 0;
  }
  return found;
}

describe.each(PROFILES)("the work of $name", (profile) => {
  const items = planItems(playbook, profile);

  it("breaks exactly the planned rules, and the same rules apply as planned", async () => {
    for (const item of items) {
      const planned = [...item.opportunities, ...item.unscored].map((one) => [
        one.rule,
        one.broken,
      ]);
      const work = workOf(item, profile, brokenRules(item));
      expect(await check(work), item.key).toEqual(Object.fromEntries(planned));
      if (work.type === "workpaper") WorkpaperContentSchema.parse(work.content);
    }
  });

  it("is right once everything is fixed", async () => {
    for (const item of items) {
      const found = await check(workOf(item, profile, new Set()));
      expect(Object.values(found), item.key).not.toContain(true);
    }
  });

  it("is planned the same way every time", () => {
    expect(planItems(playbook, profile)).toEqual(items);
  });
});
