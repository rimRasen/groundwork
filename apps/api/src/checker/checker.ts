/**
 * Runs an open check (M4.1): which rules apply to the frozen revision, what each finds,
 * and a stored record of both. An opportunity is stored whether the junior got it right
 * or not, because rates are findings divided by opportunities (docs/design/playbook.md).
 */
import { type EmailContent, runRule } from "@groundwork/core";
import { and, eq, sql } from "drizzle-orm";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import {
  checks,
  clients,
  engagements,
  findings,
  opportunities,
  workItemRevisions,
  workItems,
} from "../db/schema.js";
import { latestVersions } from "../playbook/playbook.js";

export async function runCheck(db: Database, junior: Person, checkId: string): Promise<void> {
  try {
    await asPerson(db, junior, async (tx) => {
      const [open] = await tx
        .select({
          type: workItems.type,
          content: workItemRevisions.content,
          auditReportSigned: sql<boolean>`coalesce(${engagements.auditReportSignedOn} <= current_date, false)`,
        })
        .from(checks)
        .innerJoin(workItemRevisions, eq(workItemRevisions.id, checks.revisionId))
        .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
        .innerJoin(engagements, eq(engagements.id, workItems.engagementId))
        .where(and(eq(checks.id, checkId), eq(checks.status, "running")))
        .for("update", { of: checks });
      // Already finished: running it again must not add anything.
      if (!open) return;
      if (open.type !== "email") throw new Error("workpapers can't be checked yet (M4.3)");
      const content = open.content as EmailContent;
      const work = {
        type: open.type,
        content,
        context: {
          sender: junior.user.name,
          recipientClient: await clientName(tx, content),
          auditReportSigned: open.auditReportSigned,
        },
      };

      const owner = { organizationId: junior.organization.id, juniorId: junior.user.id, checkId };
      for (const { rule, enabled, versionId } of await latestVersions(tx, owner.organizationId)) {
        if (!enabled) continue;
        const result = runRule(rule, work);
        if (result.kind !== "applied") continue;
        await tx.insert(opportunities).values({ ...owner, ruleVersionId: versionId });
        for (const problem of result.problems) {
          await tx
            .insert(findings)
            .values({ ...owner, ruleVersionId: versionId, kind: "problem", ...problem });
        }
      }
      await finish(tx, checkId, "done");
    });
  } catch (error) {
    await asPerson(db, junior, (tx) => finish(tx, checkId, "failed"));
    throw error;
  }
}

async function clientName(tx: Transaction, { to }: EmailContent): Promise<string | null> {
  if (to.type !== "client") return null;
  const [client] = await tx
    .select({ name: clients.name })
    .from(clients)
    .where(eq(clients.code, to.client));
  return client?.name ?? null;
}

function finish(tx: Transaction, checkId: string, status: "done" | "failed") {
  return tx.update(checks).set({ status, finishedAt: sql`now()` }).where(eq(checks.id, checkId));
}
