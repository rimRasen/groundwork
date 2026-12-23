/** Creates an organization and its people. Running it again changes nothing. */
import { eq } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { managerAssignments, organizations, type Role, users } from "../db/schema.js";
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
      const id = await insertPerson(tx, organization.id, { ...person, password: seed.password });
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
