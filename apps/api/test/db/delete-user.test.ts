/** House rule: a person's data is deleted with their account. */
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import * as s from "../../src/db/schema.js";
import { dispute, inRollback, ownerDb, seed } from "./fixture.js";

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
});
