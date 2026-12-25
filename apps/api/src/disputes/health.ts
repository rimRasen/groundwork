/**
 * How well each rule does (M8.3): how often it found something, and how often a junior was
 * right to disagree. Counts per rule, never per person. The database does the counting,
 * because an admin can read neither checks nor findings, and holds back what would be one
 * person's error rate (`app_rule_health` in migration `dispute_review`).
 */
import { lastFinishedMonth, rangeOf, rateOf, wholeMonths } from "@groundwork/core";
import { sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson } from "../db/request.js";
import { latestVersions } from "../playbook/playbook.js";

type Counted = {
  rule: string;
  opportunities: number | null;
  findings: number | null;
  disputes: number;
  waiting: number;
  upheld: number;
  /** Pieces of work in which it missed something, as far as reported and accepted (M8.4). */
  missed: number | null;
};

export function ruleHealth(db: Database, admin: Person, now = new Date()) {
  const month = lastFinishedMonth(now);
  return asPerson(db, admin, async (tx) => {
    const counted = await tx.execute<Counted>(sql`select * from app_rule_health()`);
    const byRule = new Map([...counted].map(({ rule, ...counts }) => [rule, counts]));
    const hard = await tx.execute<{ rule: string }>(
      sql`select rule from app_hard_for_everyone(${wholeMonths(month).from}::date)`,
    );
    const isHard = new Set([...hard].map(({ rule }) => rule));
    const latest = await latestVersions(tx, admin.organization.id);
    return {
      /** What "hard for everyone" is about; the counts have no end. */
      month,
      rules: latest
        .map(({ ruleId, versionId: _, rule, ...one }) => {
          const counts = byRule.get(ruleId);
          if (!counts) throw new Error(`rule ${one.id} was not counted`);
          return {
            ...one,
            title: rule.title,
            ...counts,
            falseAlarms: falseAlarmsOf(counts),
            hardForEveryone: isHard.has(ruleId),
          };
        })
        // What needs a look comes first.
        .sort(
          (a, b) =>
            b.upheld - a.upheld ||
            b.disputes - a.disputes ||
            (b.missed ?? 0) - (a.missed ?? 0) ||
            (a.id < b.id ? -1 : 1),
        ),
    };
  });
}

/** Known false alarms among everything the rule found. Like every rate, only from 5 cases on
 * and with its likely range. */
function falseAlarmsOf({ findings, upheld }: Pick<Counted, "findings" | "upheld">) {
  if (findings === null) return null;
  const counts = { opportunities: findings, problems: upheld };
  const [rate, range] = [rateOf(counts), rangeOf(counts)];
  return rate === null || range === null ? null : { rate, range };
}
