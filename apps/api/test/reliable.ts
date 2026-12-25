/** Evidence that a junior is reliable at a skill, as much as each step of help needs (M6.7). */
import { and, eq } from "drizzle-orm";
import * as s from "../src/db/schema.js";
import type { createTestFirm } from "./firm.js";

const DAY = 24 * 60 * 60 * 1000;
/** Clean first drafts, five a week. */
const WEEKS = { 1: 0, 2: 5, 3: 10 } as const;

/** Scores every rule, and gives the firm's junior evidence for these steps, by skill. */
export async function makeReliable(
  firm: Pick<ReturnType<typeof createTestFirm>, "owner" | "organizationId" | "ids">,
  steps: Record<string, 1 | 2 | 3>,
) {
  const { db } = firm.owner;
  const { organizationId } = firm;
  await db
    .update(s.ruleVersions)
    .set({ scored: true })
    .where(eq(s.ruleVersions.organizationId, organizationId));
  await db.delete(s.evidenceEvents).where(eq(s.evidenceEvents.organizationId, organizationId));
  for (const [key, step] of Object.entries(steps)) {
    const events = Array.from({ length: WEEKS[step] * 5 }, (_, i) => i);
    if (events.length > 0)
      await addDrafts(
        firm,
        key,
        events.map((i) => Math.floor(i / 5) * 7 + 1),
      );
  }
}

/** One scored first draft for each of these days ago. */
export async function addDrafts(
  firm: Pick<ReturnType<typeof createTestFirm>, "owner" | "organizationId" | "ids">,
  skill: string,
  daysAgo: number[],
  result: "correct" | "error" = "correct",
) {
  const { db } = firm.owner;
  const { organizationId } = firm;
  const [version] = await db
    .select({
      ruleId: s.ruleVersions.ruleId,
      ruleVersionId: s.ruleVersions.id,
      skillId: s.skills.id,
    })
    .from(s.ruleVersions)
    .innerJoin(s.skills, eq(s.skills.id, s.ruleVersions.skillId))
    .where(and(eq(s.skills.organizationId, organizationId), eq(s.skills.key, skill)))
    .limit(1);
  if (!version) throw new Error(`no rule for ${skill}`);
  await db.insert(s.evidenceEvents).values(
    daysAgo.map((days) => ({
      ...{ organizationId, juniorId: firm.ids.junior, ...version },
      ...{ kind: "first_draft" as const, result },
      occurredAt: new Date(Date.now() - days * DAY),
    })),
  );
}
