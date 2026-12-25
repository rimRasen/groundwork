/** House rule: a person's data is deleted with their account. */
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import * as s from "../../src/db/schema.js";
import { as, dispute, inRollback, ownerDb, seed, tablesContaining } from "./fixture.js";

afterAll(() => ownerDb.close());

describe("deleting a user", () => {
  it("leaves no row in any table that refers to them", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      // Every column in the database that points at a person, found from the catalog, so a
      // new table can't be forgotten here.
      const columns = await tx.execute<{ table: string; column: string }>(sql`
        select c.conrelid::regclass::text as "table", a.attname as "column"
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
        where c.contype = 'f' and c.confrelid = 'users'::regclass`);
      const referring = async (userId: string) => {
        const found: string[] = [];
        for (const { table, column } of columns) {
          const [row] = await tx.execute<{ n: number }>(
            sql`select count(*)::int as n from ${sql.identifier(table)} where ${sql.identifier(column)} = ${userId}`,
          );
          if (row && row.n > 0) found.push(`${table}.${column}`);
        }
        return found;
      };

      const everyone = Object.values(f.people);
      const before = new Set((await Promise.all(everyone.map(referring))).flat());
      expect(columns.map((c) => `${c.table}.${c.column}`).filter((c) => !before.has(c))).toEqual(
        [],
      );

      for (const userId of everyone) {
        await tx.delete(s.users).where(eq(s.users.id, userId));
        expect(await referring(userId)).toEqual([]);
      }
    }));

  it("leaves their id and email address in no column of any table", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      const emails = Object.fromEntries(
        (await tx.select().from(s.users)).map((user) => [user.id, user.email]),
      );
      // In reverse, because junior@… is also the end of other-junior@…
      for (const userId of Object.values(f.people).reverse()) {
        expect(await tablesContaining(tx, userId)).toContain("public.users");
        await tx.delete(s.users).where(eq(s.users.id, userId));
        expect(await tablesContaining(tx, userId)).toEqual([]);
        expect(await tablesContaining(tx, emails[userId] ?? "")).toEqual([]);
      }
    }));

  it("keeps a password reset without the name when the admin goes, not when the person does", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      const resets = () =>
        tx.select().from(s.passwordResets).where(eq(s.passwordResets.organizationId, f.org.id));
      const [before] = await resets();
      expect(before?.adminId).toBe(f.people.admin);
      await tx.delete(s.users).where(eq(s.users.id, f.people.admin));
      expect(await resets()).toEqual([{ ...before, adminId: null }]);
      await tx.delete(s.users).where(eq(s.users.id, f.people.junior));
      expect(await resets()).toEqual([]);
    }));

  it("is possible for an admin of their organization only", () =>
    inRollback(async (tx) => {
      const f = await seed(tx);
      await dispute(tx, f);
      const remove = (userId: string, organizationId: string) =>
        as(tx, { userId, organizationId }, () =>
          tx.delete(s.users).where(eq(s.users.id, f.people.junior)).returning({ id: s.users.id }),
        );
      for (const who of ["junior", "otherJunior", "manager", "outsider"] as const) {
        expect(await remove(f.people[who], f.org.id), who).toEqual([]);
      }
      expect(await remove(f.people.outsider, f.otherOrg.id)).toEqual([]);
      expect(await remove(f.people.admin, f.org.id)).toHaveLength(1);
      expect(await tablesContaining(tx, f.people.junior)).toEqual([]);
    }));
});
