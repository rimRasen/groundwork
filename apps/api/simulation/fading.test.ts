/**
 * Does help fade for those who got reliable, and only for them (M6.7)? The step of each
 * simulated junior on every day, from the first drafts that are planned for them. Without a
 * database, like estimates.test.ts.
 */
import {
  addMonths,
  type DayCounts,
  dayOf,
  type HelpStep,
  helpStep,
  lastDays,
} from "@groundwork/core";
import { describe, expect, it } from "vitest";
import { playbook } from "../src/labelled/work.js";
import { plannedCoaching } from "./history.js";
import { planItems } from "./plan.js";
import { PROFILES, type Profile } from "./profiles.js";

const NOW = new Date("2026-12-01T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const profileOf = (key: Profile["key"]) => PROFILES.find((one) => one.key === key) as Profile;

/** The step on each day from the junior's first one on, for each skill. */
function stepsOf(profile: Profile): Map<string, HelpStep[]> {
  const planned = plannedCoaching(profile, planItems(playbook, profile), NOW);
  const first = Date.parse(`${addMonths("2026-12", -profile.months)}-01T00:00:00Z`);
  return new Map(
    playbook.skills.map(({ id }) => {
      const rules = playbook.rules.filter(({ skill }) => skill === id).map((rule) => rule.id);
      const days = planned
        .filter(({ rule }) => rules.includes(rule))
        .flatMap(({ drafts }) => drafts)
        .map(({ at, broken }): DayCounts => {
          return { day: dayOf(at), opportunities: 1, problems: Number(broken) };
        });
      const steps = Array.from({ length: (NOW.getTime() - first) / DAY + 1 }, (_, i) => {
        const today = new Date(first + i * DAY);
        // What happens today is no evidence for today's step.
        return helpStep(
          days.filter(({ day }) => day < dayOf(today)),
          lastDays(today, 90),
        ).step;
      });
      return [id, steps];
    }),
  );
}
const highest = (steps: HelpStep[] | undefined) => Math.max(...(steps ?? []));
const skillsAt = (steps: Map<string, HelpStep[]>, step: HelpStep) =>
  [...steps].filter(([, all]) => highest(all) >= step).map(([id]) => id);

/** The rule everybody fails belongs to it. */
const HARD_SKILL = "wp.tickmarks";

describe("how much help the simulated juniors get", () => {
  it("the fast learner reaches the last step, in most skills once they go on like this", () => {
    // Four months are enough for the first skill. Two more: 3% and 1% problems.
    expect(skillsAt(stepsOf(profileOf("fast")), 3).length).toBeGreaterThanOrEqual(1);
    const later = stepsOf({ ...profileOf("fast"), months: 6 });
    expect(skillsAt(later, 3).length).toBeGreaterThanOrEqual(5);
    expect(skillsAt(later, 2)).not.toContain(HARD_SKILL);
  });

  it("the one who plateaus never does, and gets all help for the skill that stays bad", () => {
    const steps = stepsOf(profileOf("plateau"));
    expect(skillsAt(steps, 3)).toEqual([]);
    expect(highest(steps.get("comm.structure"))).toBe(1);
    const later = stepsOf({ ...profileOf("plateau"), months: 9 });
    expect(highest(later.get("comm.structure"))).toBe(1);
  });

  it("nobody loses help in their first three weeks", () => {
    for (const profile of PROFILES) {
      for (const steps of stepsOf(profile).values()) expect(highest(steps.slice(0, 21))).toBe(1);
    }
  });

  it("the one who slips after a good start gets all help back", () => {
    const steps = stepsOf(profileOf("slipping"));
    expect(skillsAt(steps, 2).length).toBeGreaterThan(0);
    expect([...steps.values()].map((all) => all.at(-1))).toEqual(playbook.skills.map(() => 1));
  });

  it("the slow and steady one, still at 25%, keeps all help", () => {
    expect(skillsAt(stepsOf(profileOf("steady")), 2)).toEqual([]);
  });
});
