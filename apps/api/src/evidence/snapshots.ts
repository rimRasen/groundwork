/**
 * Month-end numbers per junior and skill (M6.3, docs/design/skill-model.md): all a manager
 * ever reads. A month is written once and then frozen, so what somebody saw stays true when
 * evidence arrives late, is deleted, or a rule changes. Only an upheld dispute corrects it
 * (D-024). The numbers come from `estimateSkills`; nothing is calculated here.
 */
import {
  addMonths,
  dayOf,
  lastFinishedMonth,
  type Month,
  monthOf,
  wholeMonths,
} from "@groundwork/core";
import { and, asc, eq, gte, min, sql } from "drizzle-orm";
import { asSystem, type CanTransact, type Transaction } from "../db/request.js";
import {
  evidenceEvents,
  members,
  organizations,
  readinessReports,
  skillSnapshots,
  skills,
} from "../db/schema.js";
import { logError } from "../errors.js";
import { estimateSkills } from "./progress.js";

/** The table keeps a month as its first day. */
const firstDay = (month: Month) => wholeMonths(month).from;

/**
 * Freezes the finished months that aren't yet, back to when each junior started, or only
 * `month`. There is no limit to looking back: evidence is kept as long as the account, so a
 * month missed long ago can still be filled in, and a limit would leave a hole for good.
 * Safe to run at any time, any number of times. `now` is passed in for the tests. With
 * `organizationId` only that organization's: for the simulated one (M6.6).
 */
export async function runSnapshots(
  db: CanTransact,
  now: Date,
  month?: Month,
  organizationId?: string,
): Promise<{ written: number }> {
  const last = lastFinishedMonth(now);
  if (month !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new Error(`"${month}" is not a month like 2026-11`);
    }
    if (month > last) throw new Error(`${month} is not over yet`);
  }
  const all = await asSystem(db, null, (tx) =>
    tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(organizationId === undefined ? undefined : eq(organizations.id, organizationId)),
  );
  let written = 0;
  let failed = 0;
  for (const { id } of all) {
    const juniors = await asSystem(db, id, (tx) =>
      tx.select({ id: members.userId }).from(members).where(eq(members.role, "junior")),
    );
    for (const junior of juniors) {
      // One junior's failure must not cost the others their month.
      try {
        written += await asSystem(db, id, (tx) => freeze(tx, junior.id, last, month));
      } catch (error) {
        logError(error);
        failed += 1;
      }
    }
  }
  if (failed > 0) throw new Error(`snapshots failed for ${failed} junior(s)`);
  return { written };
}

/**
 * Whoever writes a junior's snapshots waits here for whoever is doing so already. Two runs
 * then can't write the same month, and a dispute can't be decided between a run's reading
 * and writing. Null when they are no longer a member.
 */
async function lockMember(tx: Transaction, juniorId: string) {
  const [member] = await tx
    .select()
    .from(members)
    .where(eq(members.userId, juniorId))
    .for("no key update");
  return member ?? null;
}

async function freeze(tx: Transaction, juniorId: string, last: Month, only?: Month) {
  const member = await lockMember(tx, juniorId);
  if (member?.role !== "junior") return 0;
  const [evidence] = await tx
    .select({ first: min(evidenceEvents.occurredAt) })
    .from(evidenceEvents)
    .where(eq(evidenceEvents.juniorId, juniorId));
  // Simulated history (M6.6) is older than the account it belongs to.
  const started = [member.createdAt, evidence?.first ?? member.createdAt]
    .map((moment) => monthOf(dayOf(moment)))
    .sort()[0] as Month;
  // Any row means that the whole month is frozen, also for skills that were added since.
  const frozen = await tx
    .selectDistinct({ month: skillSnapshots.month })
    .from(skillSnapshots)
    .where(eq(skillSnapshots.juniorId, juniorId));
  const isFrozen = new Set(frozen.map((one) => monthOf(one.month)));
  const ids = new Map(
    (await tx.select({ id: skills.id, key: skills.key }).from(skills)).map((s) => [s.key, s.id]),
  );

  let written = 0;
  for (let month = started; month <= last; month = addMonths(month, 1)) {
    if (isFrozen.has(month) || (only !== undefined && month !== only)) continue;
    const estimates = await estimateSkills(tx, juniorId, wholeMonths(month), month);
    if (estimates.length === 0) continue;
    // Without evidence too: a row with zeros says "nothing in this month", and freezes that.
    await tx.insert(skillSnapshots).values(
      estimates.map(({ skill, opportunities, problems, trend }) => ({
        organizationId: member.organizationId,
        juniorId,
        skillId: ids.get(skill.id) as string,
        month: firstDay(month),
        opportunities,
        problems,
        trend: trend.label,
      })),
    );
    written += estimates.length;
  }
  return written;
}

/**
 * Corrects the month-end numbers after an upheld dispute (D-024), in the transaction that
 * corrects the event. Must act as the system.
 *
 * - The month of the event is calculated again for that skill.
 * - Later months keep their counts, but a trend that compares with the corrected month is
 *   named again. It would otherwise contradict the numbers next to it.
 * - A month that a final report uses stays as it was. If that is the event's own month,
 *   nothing changes: later trends then still fit the number that is shown for it.
 */
export async function recalculateSnapshots(
  tx: Transaction,
  corrected: { juniorId: string; skillId: string; occurredAt: Date },
): Promise<void> {
  const { juniorId, skillId } = corrected;
  const month = monthOf(dayOf(corrected.occurredAt));
  // Without a membership their reports can't be read, so nothing may be changed either.
  if (!(await lockMember(tx, juniorId))) return;
  const written = await tx
    .select({ id: skillSnapshots.id, month: skillSnapshots.month, key: skills.key })
    .from(skillSnapshots)
    .innerJoin(skills, eq(skills.id, skillSnapshots.skillId))
    .where(
      and(
        eq(skillSnapshots.juniorId, juniorId),
        eq(skillSnapshots.skillId, skillId),
        gte(skillSnapshots.month, firstDay(month)),
      ),
    )
    .orderBy(asc(skillSnapshots.month));
  if (written.length === 0) return;
  const reports = await finalReports(tx, juniorId);
  const isFinal = (one: Month) => {
    const { from, to } = wholeMonths(one);
    return reports.some(({ periodStart, periodEnd }) => periodStart <= to && periodEnd >= from);
  };
  if (isFinal(month)) return;

  for (const { id, key, month: day } of written) {
    const at = monthOf(day);
    if (isFinal(at)) continue;
    const all = await estimateSkills(tx, juniorId, wholeMonths(at), at);
    const now = all.find(({ skill }) => skill.id === key);
    if (!now) continue;
    const { opportunities, problems, trend } = now;
    if (at === month) {
      await tx
        .update(skillSnapshots)
        .set({ opportunities, problems, trend: trend.label })
        .where(eq(skillSnapshots.id, id));
    } else if (trend.now && trend.before && trend.before.from <= month) {
      await tx.update(skillSnapshots).set({ trend: trend.label }).where(eq(skillSnapshots.id, id));
    }
  }
}

/**
 * The periods of the junior's final reports. No policy lets a job read reports, but the
 * junior reads their own once shared, so this one query is made as the junior too.
 */
async function finalReports(tx: Transaction, juniorId: string) {
  const setUser = (id: string) => tx.execute(sql`select set_config('app.user_id', ${id}, true)`);
  const [before] = await tx.execute<{ id: string | null }>(
    sql`select current_setting('app.user_id', true) as id`,
  );
  await setUser(juniorId);
  const found = await tx
    .select({ periodStart: readinessReports.periodStart, periodEnd: readinessReports.periodEnd })
    .from(readinessReports)
    .where(and(eq(readinessReports.juniorId, juniorId), eq(readinessReports.state, "final")));
  await setUser(before?.id ?? "");
  return found;
}
