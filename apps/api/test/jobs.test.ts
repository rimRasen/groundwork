/** pg-boss as the restricted app role: it runs the planned jobs, and can't do more. */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabase } from "../src/db/client.js";
import { startJobs } from "../src/jobs/jobs.js";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";

const owner = createDatabase(testDatabaseOwnerUrl, { maxConnections: 1 });
const app = createDatabase(testDatabaseUrl, { maxConnections: 1 });
const forgetJobs = () => owner.sql`delete from pgboss.job`;

beforeEach(async () => {
  await forgetJobs();
});
afterAll(async () => {
  await forgetJobs();
  await Promise.all([owner.close(), app.close()]);
});

/** For the jobs a test is not about. */
const idle = { retention: async () => {}, snapshot: async () => {} };

/** As if the API was last running this many days ago. */
async function missDays(days: number) {
  const then = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  await owner.sql`update pgboss.version set cron_on = ${then}`;
  await owner.sql`update pgboss.schedule set sent_on = ${then}, updated_on = ${then}, created_on = ${then}`;
}

it("plans the retention job once a day and the snapshots once a month", async () => {
  expect(await app.sql`select name, cron, timezone from pgboss.schedule order by name`).toEqual([
    { name: "retention", cron: "0 3 * * *", timezone: "UTC" },
    { name: "snapshot", cron: "0 4 1 * *", timezone: "UTC" },
  ]);
});

describe("the snapshot job", () => {
  it("runs once after the API was down for months", async () => {
    await missDays(100);
    const errors: unknown[] = [];
    const snapshot = vi.fn(async () => {});
    const jobs = startJobs(testDatabaseUrl, { ...idle, snapshot }, (error) => errors.push(error));
    try {
      await jobs.started;
      await vi.waitFor(
        async () =>
          expect(
            await owner.sql`select state::text from pgboss.job where name = 'snapshot'`,
          ).toEqual([{ state: "completed" }]),
        { timeout: 30_000 },
      );
    } finally {
      await jobs.stop();
    }
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);
  }, 40_000);
});

describe("the retention job", () => {
  it("runs once after the API was down at 03:00, without errors", async () => {
    await missDays(2);
    const errors: unknown[] = [];
    const retention = vi.fn(async () => {});
    const jobs = startJobs(testDatabaseUrl, { ...idle, retention }, (error) => errors.push(error));
    try {
      await jobs.started;
      await vi.waitFor(() => expect(retention).toHaveBeenCalled(), { timeout: 20_000 });
      await vi.waitFor(
        async () =>
          expect(
            await owner.sql`select state::text from pgboss.job where name = 'retention'`,
          ).toEqual([{ state: "completed" }]),
        { timeout: 10_000 },
      );
    } finally {
      await jobs.stop();
    }
    expect(retention).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);
  }, 40_000);

  it("is tried again after a failure, and the error's details stay out of the database", async () => {
    await missDays(2);
    const errors: unknown[] = [];
    const failure = new Error("Failing row contains (secret words)");
    const retention = vi.fn(async () => {
      throw failure;
    });
    const jobs = startJobs(testDatabaseUrl, { ...idle, retention }, (error) => errors.push(error));
    try {
      await jobs.started;
      await vi.waitFor(
        async () =>
          expect(
            await owner.sql`select state::text from pgboss.job where name = 'retention'`,
          ).toEqual([{ state: "retry" }]),
        { timeout: 20_000 },
      );
    } finally {
      await jobs.stop();
    }
    expect(errors).toEqual([failure]);
    const [job] = await owner.sql`select output::text from pgboss.job where name = 'retention'`;
    expect(job?.output).toContain("retention failed");
    expect(job?.output).not.toContain("secret words");
  }, 40_000);
});

describe("the app role", () => {
  it.each([
    ["create tables", "create table pgboss.mine (id int)"],
    ["change tables", "alter table pgboss.job_common add column mine int"],
    ["queue commands for the owner", "insert into pgboss.bam (name) values ('x')"],
    ["change the schema version", "update pgboss.version set version = 1"],
    ["remove the schedule", "delete from pgboss.schedule"],
  ])("can't %s", async (_name, statement) => {
    await expect(app.sql.unsafe(statement)).rejects.toThrow(/permission denied|must be owner/);
  });
});
