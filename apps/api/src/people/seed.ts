/**
 * Creates an organization and its people. Running it again changes nothing. Their password is
 * public on purpose, so it counts as their own (D-031) and they need not choose another.
 */
import { verifyPassword } from "better-auth/crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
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
      if (ids.has(person.email)) continue;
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
    await acceptPublicPassword(tx, {
      slug: seed.organization.slug,
      emails: seed.people.map(({ email }) => email),
      password: seed.password,
    });
    return organization.id;
  });
}

/**
 * For people from before D-031, whose password a script set: it counts as their own. Only
 * these addresses in this firm, and not if an admin has given them another password since.
 * Must run on the owner connection. Returns how many it was needed for.
 */
export async function acceptPublicPassword(
  ownerDb: Pick<Database, "select" | "update">,
  { slug, emails, password }: { slug: string; emails: readonly string[]; password: string },
): Promise<number> {
  if (emails.length === 0) return 0;
  const waiting = await ownerDb
    .select({ id: accounts.id, hash: accounts.password })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .innerJoin(members, eq(members.userId, accounts.userId))
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(
      and(
        eq(organizations.slug, slug),
        inArray(users.email, [...emails]),
        isNull(accounts.ownPasswordAt),
      ),
    );
  let count = 0;
  for (const { id, hash } of waiting) {
    if (!hash || !(await verifyPassword({ hash, password }))) continue;
    await ownerDb
      .update(accounts)
      .set({ ownPasswordAt: sql`now()` })
      // Unless the password was changed in the meantime.
      .where(and(eq(accounts.id, id), eq(accounts.password, hash)));
    count++;
  }
  return count;
}
