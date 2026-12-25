/** What `pnpm demo` asks and adds to the database. The large parts are made by `pnpm seed`. */
import { isDeepStrictEqual } from "node:util";
import type { EmailContent } from "@groundwork/core";
import { and, eq, sql } from "drizzle-orm";
import { createDatabase, type Database } from "../src/db/client.js";
import {
  members,
  organizations,
  rules,
  skillSnapshots,
  users,
  workItemRevisions,
  workItems,
} from "../src/db/schema.js";
import { loadLabelledEmails } from "../src/labelled/format.js";
import { createEmail } from "../src/work/work-items.js";
import type { HistoryState, Probe, SampleEmail } from "./prepare.js";

export const DEMO_FIRM = "quillmont-ashe";
export const SIMULATED_FIRM = "simulated-history";
const JUNIOR = "lena@quillmont.example";

/** Whether both roles can sign in to the database. */
export async function probeDatabase(...urls: string[]): Promise<Probe> {
  for (const url of urls) {
    const { sql: query, close } = createDatabase(url, {
      maxConnections: 1,
      connectTimeoutSeconds: 3,
    });
    try {
      await query`select 1`;
    } catch (error) {
      const { code } = error as { code?: unknown };
      if (code === "28P01" || code === "28000") return "refused";
      if (code === "3D000") return "no_database";
      return "waiting";
    } finally {
      await close();
    }
  }
  return "ready";
}

/** The playbook is loaded last, so a firm that has rules is complete. */
export async function hasFirm(owner: Database, slug = DEMO_FIRM): Promise<boolean> {
  const [rule] = await owner
    .select({ id: rules.id })
    .from(rules)
    .innerJoin(organizations, eq(organizations.id, rules.organizationId))
    .where(eq(organizations.slug, slug))
    .limit(1);
  return rule !== undefined;
}

/**
 * The simulation installs its clock before it writes and removes it at the end, also after an
 * error, and the month-end numbers come last. So a clock or no numbers: it didn't finish.
 */
export async function historyState(owner: Database, slug = SIMULATED_FIRM): Promise<HistoryState> {
  const [firm] = await owner
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, slug));
  if (!firm) return "missing";
  const [clock] = await owner.execute<{ found: boolean }>(
    sql`select to_regnamespace('simulated_clock') is not null as found`,
  );
  const [numbers] = await owner
    .select({ id: skillSnapshots.id })
    .from(skillSnapshots)
    .where(eq(skillSnapshots.organizationId, firm.id))
    .limit(1);
  return clock?.found || !numbers ? "unfinished" : "complete";
}

/**
 * An email whose AI answers are saved (apps/api/cassettes), word for word: another text would
 * have none. A colleague signed it, which is one of the two problems that a check finds.
 */
export function sampleEmail(): { engagement: string; content: EmailContent } {
  const email = loadLabelledEmails().find(({ id }) => id === "E19");
  if (!email) throw new Error("no labelled email E19");
  const { engagement, to, subject, body, attachments } = email;
  return { engagement, content: { to, subject, body, attachments } };
}

const juniorOf = async (owner: Database, email: string) => {
  const [found] = await owner
    .select({
      user: { id: users.id, name: users.name, email: users.email },
      organization: { id: organizations.id, name: organizations.name },
    })
    .from(users)
    .innerJoin(members, eq(members.userId, users.id))
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(and(eq(users.email, email), eq(members.role, "junior")));
  return found && { ...found, role: "junior" as const };
};

/** Whether a draft still has, in its newest version, the text that the saved answers are for. */
export async function sampleEmailState(owner: Database, email = JUNIOR): Promise<SampleEmail> {
  const junior = await juniorOf(owner, email);
  if (!junior) return "no_junior";
  const newest = await owner
    .selectDistinctOn([workItemRevisions.workItemId], { content: workItemRevisions.content })
    .from(workItemRevisions)
    .innerJoin(workItems, eq(workItems.id, workItemRevisions.workItemId))
    .where(and(eq(workItems.juniorId, junior.user.id), eq(workItems.status, "draft")))
    .orderBy(workItemRevisions.workItemId, sql`${workItemRevisions.number} desc`);
  const { content } = sampleEmail();
  return newest.some((one) => isDeepStrictEqual(one.content, content)) ? "ready" : "used";
}

/** As the junior and through the service, like in the app. */
export async function addSampleEmail(owner: Database, app: Database, email = JUNIOR) {
  const junior = await juniorOf(owner, email);
  if (!junior) throw new Error(`no junior ${email}`);
  return createEmail(app, junior, sampleEmail());
}
