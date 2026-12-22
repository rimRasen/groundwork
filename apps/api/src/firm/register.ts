/** The firm's clients, engagements, workpaper index and staff, from data/firm/register.yaml. */
import { and, eq } from "drizzle-orm";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { Database } from "../db/client.js";
import {
  clients,
  engagements,
  engagementWorkpapers,
  firmStaff,
  members,
  users,
} from "../db/schema.js";

const Register = z.strictObject({
  clients: z.array(z.strictObject({ code: z.string(), name: z.string() })),
  engagements: z.array(
    z.strictObject({
      client: z.string(),
      code: z.string(),
      period_end: z.iso.date(),
      audit_report_signed_on: z.iso.date().optional(),
      /** Reference → title. */
      workpapers: z.record(z.string(), z.string()).default({}),
    }),
  ),
  /** Initials → name. */
  staff: z.record(z.string(), z.string()),
});
export type Register = z.infer<typeof Register>;

export const parseRegister = (text: string): Register => Register.parse(parseYaml(text));

/** Adds what is missing; rows that exist stay as they are. Needs the owner connection. */
export async function loadRegister(
  ownerDb: Database,
  organizationId: string,
  register: Register,
): Promise<void> {
  await ownerDb.transaction(async (tx) => {
    for (const client of register.clients) {
      await tx
        .insert(clients)
        .values({ organizationId, ...client })
        .onConflictDoNothing();
    }
    const clientIds = new Map(
      (await tx.select().from(clients).where(eq(clients.organizationId, organizationId))).map(
        (c) => [c.code, c.id],
      ),
    );
    for (const engagement of register.engagements) {
      const clientId = clientIds.get(engagement.client);
      if (!clientId) throw new Error(`${engagement.code}: unknown client ${engagement.client}`);
      await tx
        .insert(engagements)
        .values({
          organizationId,
          clientId,
          code: engagement.code,
          periodEnd: engagement.period_end,
          auditReportSignedOn: engagement.audit_report_signed_on,
        })
        .onConflictDoNothing();
      const [row] = await tx
        .select({ id: engagements.id })
        .from(engagements)
        .where(
          and(
            eq(engagements.organizationId, organizationId),
            eq(engagements.code, engagement.code),
          ),
        );
      const index = Object.entries(engagement.workpapers);
      if (!row || index.length === 0) continue;
      await tx
        .insert(engagementWorkpapers)
        .values(
          index.map(([reference, title]) => ({
            organizationId,
            engagementId: row.id,
            reference,
            title,
          })),
        )
        .onConflictDoNothing();
    }
    // Staff who sign in are linked by name, which is unique in the fictional firm.
    const accounts = await tx
      .select({ id: users.id, name: users.name })
      .from(users)
      .innerJoin(members, eq(members.userId, users.id))
      .where(eq(members.organizationId, organizationId));
    for (const [initials, name] of Object.entries(register.staff)) {
      const userId = accounts.find((account) => account.name === name)?.id;
      await tx
        .insert(firmStaff)
        .values({ organizationId, name, initials, userId })
        .onConflictDoNothing();
    }
  });
}
