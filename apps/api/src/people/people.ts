/** People in an organization: adding, listing and deleting them, and who manages whom. */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { PASSWORD_LENGTH, type Person } from "../auth/auth.js";
import type { Database } from "../db/client.js";
import { asPerson, type Transaction } from "../db/request.js";
import {
  accounts,
  managerAssignments,
  members,
  passwordResets,
  role,
  sessions,
  users,
} from "../db/schema.js";
import { AppError } from "../errors.js";

const password = z.string().min(PASSWORD_LENGTH.min).max(PASSWORD_LENGTH.max);

export const NewPerson = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().trim().toLowerCase(),
  password,
  role: z.enum(role.enumValues),
});
export type NewPerson = z.infer<typeof NewPerson>;

/** What an admin sets for somebody who forgot theirs. */
export const FirstPassword = z.object({ password });
/** What people send to choose their own. */
export const NewPassword = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_LENGTH.max),
  newPassword: password,
});

export const Assignment = z.object({ managerId: z.uuid(), juniorId: z.uuid() });
export type Assignment = z.infer<typeof Assignment>;

/** Password hashes and sessions are out of reach of every other query. */
async function asSignIn<T>(tx: Transaction, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`select set_config('app.actor', 'auth', true)`);
  const result = await fn();
  await tx.execute(sql`select set_config('app.actor', '', true)`);
  return result;
}

/**
 * Adds the user, their membership and their password. Returns the new id. They must choose
 * their own password (D-031), unless `ownPassword` says that this one counts as theirs.
 */
export async function insertPerson(
  tx: Transaction,
  organizationId: string,
  person: NewPerson,
  { ownPassword = false } = {},
) {
  // Made here instead of by the database: the row can't be read back until the
  // membership exists, because nobody may see people outside their organization.
  const id = randomUUID();
  await tx.insert(users).values({ id, name: person.name, email: person.email });
  await tx.insert(members).values({ organizationId, userId: id, role: person.role });
  const password = await hashPassword(person.password);
  await asSignIn(tx, () =>
    tx.insert(accounts).values({
      ...{ userId: id, accountId: id, providerId: "credential", password },
      ownPasswordAt: ownPassword ? sql`now()` : null,
    }),
  );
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

/**
 * Gives somebody who forgot their password a new first one (D-031). All their sessions end,
 * and at the next sign-in they must choose their own again. The person is told who did it and
 * when (D-032): that is written in the same transaction, so there is no reset without it.
 */
export async function setFirstPassword(
  db: Database,
  admin: Person,
  userId: string,
  firstPassword: string,
) {
  const parsed = z.uuid().toLowerCase().safeParse(userId);
  if (!parsed.success) throw new AppError("person_not_found", 404);
  const id = parsed.data;
  // Theirs is changed with the current one, or by another admin.
  if (id === admin.user.id) throw new AppError("cannot_reset_yourself", 409);
  const hash = await hashPassword(firstPassword);
  await asPerson(db, admin, async (tx) => {
    // The sign-in tables know no organization, so this decides whose password it may be.
    const [member] = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(and(eq(members.userId, id), eq(members.organizationId, admin.organization.id)))
      .for("update");
    if (!member) throw new AppError("person_not_found", 404);
    await tx.insert(passwordResets).values({
      ...{ organizationId: admin.organization.id, userId: id, adminId: admin.user.id },
    });
    await asSignIn(tx, async () => {
      await tx
        .update(accounts)
        .set({ password: hash, ownPasswordAt: null, updatedAt: sql`now()` })
        .where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential")));
      await tx.delete(sessions).where(eq(sessions.userId, id));
    });
  });
}

/** Every time an admin set a new first password for this person, newest first (D-032). */
export async function myPasswordResets(db: Database, person: Person) {
  const rows = await asPerson(db, person, (tx) =>
    tx
      .select({ name: users.name, at: passwordResets.createdAt })
      .from(passwordResets)
      .leftJoin(users, eq(users.id, passwordResets.adminId))
      .where(eq(passwordResets.userId, person.user.id))
      .orderBy(desc(passwordResets.createdAt)),
  );
  // Without a name once the admin's account is deleted.
  return rows.map(({ name, at }) => ({ admin: name === null ? null : { name }, at }));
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
