/** pg-boss as the restricted app role: it runs the daily job, and can't do more (M3.8). */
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

/** As if the API was last running two days ago. */
async function missTwoDays() {
  const then = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  await owner.sql`update pgboss.version set cron_on = ${then}`;
  await owner.sql`update pgboss.schedule set sent_on = ${then}, updated_on = ${then}, created_on = ${then}`;
}

describe("the retention job", () => {
  it("is planned once a day", async () => {
    expect(await app.sql`select name, cron, timezone from pgboss.schedule`).toEqual([
      { name: "retention", cron: "0 3 * * *", timezone: "UTC" },
    ]);
  });

  it("runs once after the API was down at 03:00, without errors", async () => {
    await missTwoDays();
    const errors: unknown[] = [];
    const retention = vi.fn(async () => {});
    const jobs = startJobs(testDatabaseUrl, { retention }, (error) => errors.push(error));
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
    await missTwoDays();
    const errors: unknown[] = [];
    const failure = new Error("Failing row contains (secret words)");
    const retention = vi.fn(async () => {
      throw failure;
    });
    const jobs = startJobs(testDatabaseUrl, { retention }, (error) => errors.push(error));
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
