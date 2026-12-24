/**
 * The simulated juniors (M6.6) and how often each really breaks a rule. These rates were
 * chosen before the first run and are not to be changed because a page looks dull: they are
 * the truth that the skill model's numbers are compared with.
 */
import type { Rule } from "@groundwork/core";

/** The rule everybody fails, whatever else they learn: "Checked" in the legend. */
export const HARD_RULE = "WP-TICK-02";

/** How a problem ends, as the chance of each. What is left over is submitted as it is. */
export type Coaching = {
  flag: number;
  question: number;
  pointer: number;
  reveal: number;
  shortOnTime: number;
};

export type Profile = {
  key: "fast" | "steady" | "plateau" | "hard-rule" | "slipping";
  name: string;
  initials: string;
  /** How many finished months they have been here. */
  months: number;
  /** The rate for a rule of ordinary difficulty in their first (0), second, ... month. */
  usual: (month: number, skill: string) => number;
  hardRule: number;
  coaching: Coaching;
};

export const PROFILES: readonly Profile[] = [
  {
    key: "fast",
    name: "Nina Falk (simulated)",
    initials: "NF",
    months: 4,
    // Halves every month: 45%, 23%, 11%, 6%.
    usual: (month) => 0.45 * 0.5 ** month,
    hardRule: 0.65,
    coaching: { flag: 0.4, question: 0.35, pointer: 0.15, reveal: 0.05, shortOnTime: 0.03 },
  },
  {
    key: "steady",
    name: "Pavel Stern (simulated)",
    initials: "PS",
    months: 6,
    // 4 points less every month: from 45% to 25%.
    usual: (month) => 0.45 - 0.04 * month,
    hardRule: 0.65,
    coaching: { flag: 0.2, question: 0.3, pointer: 0.3, reveal: 0.12, shortOnTime: 0.05 },
  },
  {
    key: "plateau",
    name: "Dina Plath (simulated)",
    initials: "DP",
    months: 6,
    // Gets better at everything (40% to 7%), but email structure stays at 35%.
    usual: (month, skill) => (skill === "comm.structure" ? 0.35 : 0.4 * 0.7 ** month),
    hardRule: 0.65,
    coaching: { flag: 0.25, question: 0.3, pointer: 0.2, reveal: 0.1, shortOnTime: 0.12 },
  },
  {
    key: "hard-rule",
    name: "Hugo Reiss (simulated)",
    initials: "HR",
    months: 5,
    // Good from the start (15% to 8%), except at the rule everybody fails.
    usual: (month) => 0.15 * 0.85 ** month,
    hardRule: 0.8,
    coaching: { flag: 0.35, question: 0.3, pointer: 0.2, reveal: 0.1, shortOnTime: 0.03 },
  },
  {
    key: "slipping",
    name: "Ivo Kern (simulated)",
    initials: "IK",
    months: 6,
    // A good start (12% for three months), then in a hurry: 30%.
    usual: (month) => (month < 3 ? 0.12 : 0.3),
    hardRule: 0.65,
    coaching: { flag: 0.3, question: 0.25, pointer: 0.15, reveal: 0.12, shortOnTime: 0.15 },
  },
];

/** Some rules are easier to forget than others: times the usual rate. 1 when not listed. */
const DIFFICULTY: Record<string, number> = {
  "COMM-STR-01": 0.8,
  "COMM-STR-02": 1.4,
  "COMM-STR-04": 0.7,
  "COMM-DIS-01": 1.3,
  "COMM-DIS-02": 0.8,
  "COMM-CONF-02": 0.6,
  "COMM-CONF-03": 1.2,
  "WP-REF-01": 0.7,
  "WP-REF-02": 1.3,
  "WP-SIGN-02": 0.6,
  "WP-ACC-01": 0.7,
  "WP-CONC-01": 0.6,
  "WP-CONC-02": 1.2,
  "WP-CONC-03": 1.4,
};

/** The chance that this junior's first draft breaks the rule, each time that it applies. */
export function trueRate(profile: Profile, rule: Pick<Rule, "id" | "skill">, month: number) {
  if (rule.id === HARD_RULE) return profile.hardRule;
  return profile.usual(month, rule.skill) * (DIFFICULTY[rule.id] ?? 1);
}
