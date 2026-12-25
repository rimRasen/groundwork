/**
 * Creates an organization and its people. Running it again changes nothing. Their password is
 * public on purpose, so it counts as their own (D-031) and they need not choose another.
 */
import { verifyPassword } from "better-auth/crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import type { Transaction } from "../db/request.js";
import {
  accounts,
  managerAssignments,
  members,
  organizations,
  type Role,
  users,
} from "../db/schema.js";
import { insertPerson } from "./people.js";

export type PeopleSeed = {
  organization: { name: string; slug: string };
  people: readonly { name: string; email: string; role: Role; manager?: string }[];
  password: string;
};

/** Must run on the owner connection: it creates the organization itself. */
export async function seedPeople(ownerDb: Database, seed: PeopleSeed): Promise<string> {
  return ownerDb.transaction(async (tx) => {
    await tx.insert(organizations).values(seed.organization).onConflictDoNothing();
    const [organization] = await tx
      .select()
      .from(organizations)
      .where(eq(organizations.slug, seed.organization.slug));
    if (!organization) throw new Error(`no organization ${seed.organization.slug}`);

    const ids = new Map((await tx.select().from(users)).map((user) => [user.email, user.id]));
    for (const { manager: _, ...person } of seed.people) {
      const known = ids.get(person.email);
      if (known) {
        await markAsOwn(tx, organization.id, known, seed.password);
        continue;
      }
      const added = { ...person, password: seed.password };
      const id = await insertPerson(tx, organization.id, added, { ownPassword: true });
      ids.set(person.email, id);
    }
    for (const { email, manager } of seed.people) {
      const juniorId = ids.get(email);
      const managerId = manager && ids.get(manager);
      if (!juniorId || !managerId) continue;
      await tx
        .insert(managerAssignments)
        .values({ organizationId: organization.id, managerId, juniorId })
        .onConflictDoNothing();
    }
    return organization.id;
  });
}

/** For people from before D-031. Not if an admin has given them another password since. */
async function markAsOwn(
  tx: Transaction,
  organizationId: string,
  userId: string,
  password: string,
) {
  const [account] = await tx
    .select({ id: accounts.id, hash: accounts.password })
    .from(accounts)
    .innerJoin(members, eq(members.userId, accounts.userId))
    .where(
      and(
        eq(accounts.userId, userId),
        eq(members.organizationId, organizationId),
        isNull(accounts.ownPasswordAt),
      ),
    );
  if (!account?.hash || !(await verifyPassword({ hash: account.hash, password }))) return;
  await tx.update(accounts).set({ ownPasswordAt: sql`now()` }).where(eq(accounts.id, account.id));
}
