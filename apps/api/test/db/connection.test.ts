import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createDatabase, isDatabaseReachable } from "../../src/db/client.js";
import { rollbackAfter, testDb } from "../db.js";
import { testDatabaseOwnerUrl } from "../env.js";
import { withoutDatabase } from "../fakes.js";

const owner = createDatabase(testDatabaseOwnerUrl, { maxConnections: 1 });

beforeAll(async () => {
  // A throwaway table created by the owner, like a migration would.
  await owner.sql`create table if not exists connection_test_probe (id int primary key)`;
});

afterAll(async () => {
  await owner.sql`drop table if exists connection_test_probe`;
  await owner.close();
  await testDb.close();
});

describe("test database connection", () => {
  it("uses the test database, never the development one", async () => {
    const [row] = await testDb.sql`select current_database() as name`;
    expect(row?.name).toBe("groundwork_test");
  });

  it("connects as a role that row-level security applies to", async () => {
    const [role] = await testDb.sql`
      select rolsuper, rolbypassrls from pg_roles where rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("can write to tables the owner creates", async () => {
    await rollbackAfter(async (tx) => {
      await tx.execute(sql`insert into connection_test_probe (id) values (1)`);
      const rows = await tx.execute(sql`select id from connection_test_probe`);
      expect(rows).toHaveLength(1);
    });
  });

  it("rolls back everything written inside rollbackAfter", async () => {
    await rollbackAfter(async (tx) => {
      await tx.execute(sql`insert into connection_test_probe (id) values (2)`);
    });
    const [row] = await testDb.sql`select count(*)::int as n from connection_test_probe`;
    expect(row?.n).toBe(0);
  });
});

describe("GET /health with a real database", () => {
  it("reports the database as ok", async () => {
    const app = createApp({
      ...withoutDatabase,
      checkDatabase: () => isDatabaseReachable(testDb.sql),
    });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("reports an unreachable database", async () => {
    const nowhere = createDatabase("postgres://nobody:none@127.0.0.1:1/none", {
      maxConnections: 1,
      connectTimeoutSeconds: 2,
    });
    const app = createApp({
      ...withoutDatabase,
      checkDatabase: () => isDatabaseReachable(nowhere.sql),
    });
    const res = await app.request("/health");
    expect(res.status).toBe(503);
    await nowhere.close();
  });
});
