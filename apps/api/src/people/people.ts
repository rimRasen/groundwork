/** People in an organization: adding, listing and deleting them, and who manages whom. */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import { accounts, managerAssignments, members, role, users } from "../db/schema.js";
import { AppError } from "../errors.js";

export const NewPerson = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(12).max(128),
  role: z.enum(role.enumValues),
});
export type NewPerson = z.infer<typeof NewPerson>;

export const Assignment = z.object({ managerId: z.uuid(), juniorId: z.uuid() });
export type Assignment = z.infer<typeof Assignment>;

/** Adds the user, their membership and their password. Returns the new id. */
export async function insertPerson(tx: Transaction, organizationId: string, person: NewPerson) {
  // Made here instead of by the database: the row can't be read back until the
  // membership exists, because nobody may see people outside their organization.
  const id = randomUUID();
  await tx.insert(users).values({ id, name: person.name, email: person.email });
  await tx.insert(members).values({ organizationId, userId: id, role: person.role });
  const password = await hashPassword(person.password);
  await tx.execute(sql`select set_config('app.actor', 'auth', true)`);
  await tx
    .insert(accounts)
    .values({ userId: id, accountId: id, providerId: "credential", password });
  await tx.execute(sql`select set_config('app.actor', '', true)`);
  return id;
}

export async function addPerson(db: Database, admin: Person, person: NewPerson) {
  try {
    const id = await asPerson(db, admin, (tx) => insertPerson(tx, admin.organization.id, person));
    return { id };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    if (cause?.code === "23505") throw new AppError("email_taken", 409);
    throw error;
  }
}

/**
 * Deletes the person's account (M3.8). Everything that is theirs, their sessions included,
 * goes with the `users` row by cascade.
 */
export async function deletePerson(db: Database, admin: Person, userId: string) {
  const parsed = z.uuid().toLowerCase().safeParse(userId);
  if (!parsed.success) throw new AppError("person_not_found", 404);
  const id = parsed.data;
  if (id === admin.user.id) throw new AppError("cannot_delete_yourself", 409);
  await asPerson(db, admin, async (tx) => {
    // Locked, so two admins deleting each other at the same moment can't both succeed and
    // leave the organization without one.
    const admins = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(eq(members.role, "admin"))
      .orderBy(asc(members.userId))
      .for("update");
    if (!admins.some((a) => a.userId === admin.user.id)) throw new AppError("forbidden", 403);
    // Row-level security hides people outside the admin's organization.
    const deleted = await tx.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (deleted.length === 0) throw new AppError("person_not_found", 404);
  });
}

export function listPeople(db: Database, admin: Person) {
  return asPerson(db, admin, async (tx) => {
    const people = await tx
      .select({ id: users.id, name: users.name, email: users.email, role: members.role })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .orderBy(asc(users.name));
    const assigned = await tx.select().from(managerAssignments);
    return people.map((person) => ({
      ...person,
      managerIds: assigned.filter((a) => a.juniorId === person.id).map((a) => a.managerId),
    }));
  });
}

export function assignJunior(db: Database, admin: Person, { managerId, juniorId }: Assignment) {
  return asPerson(db, admin, async (tx) => {
    const found = await tx
      .select({ userId: members.userId, role: members.role })
      .from(members)
      .where(inArray(members.userId, [managerId, juniorId]));
    const hasRole = (id: string, wanted: string) =>
      found.some((m) => m.userId === id && m.role === wanted);
    if (!hasRole(managerId, "manager") || !hasRole(juniorId, "junior")) {
      throw new AppError("invalid_assignment", 422);
    }
    await tx
      .insert(managerAssignments)
      .values({ organizationId: admin.organization.id, managerId, juniorId })
      .onConflictDoNothing();
  });
}

/**
 * Ends an assignment (M3.2). The manager loses access to the junior's data at once, because
 * row-level security looks the assignment up for every query. Nothing to end is not an error.
 */
export async function endAssignment(
  db: Database,
  admin: Person,
  ids: { managerId: string; juniorId: string },
) {
  const parsed = Assignment.safeParse(ids);
  if (!parsed.success) return;
  const { managerId, juniorId } = parsed.data;
  // Row-level security hides assignments of other organizations.
  await asPerson(db, admin, (tx) =>
    tx
      .delete(managerAssignments)
      .where(
        and(eq(managerAssignments.managerId, managerId), eq(managerAssignments.juniorId, juniorId)),
      ),
  );
}

export function listMyJuniors(db: Database, manager: Person) {
  return asPerson(db, manager, (tx) =>
    tx
      .select({ id: users.id, name: users.name })
      .from(managerAssignments)
      .innerJoin(users, eq(users.id, managerAssignments.juniorId))
      .where(
        and(
          eq(managerAssignments.managerId, manager.user.id),
          eq(managerAssignments.organizationId, manager.organization.id),
        ),
      )
      .orderBy(asc(users.name)),
  );
}
