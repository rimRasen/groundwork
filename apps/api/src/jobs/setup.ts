/**
 * The job queue's tables, in their own `pgboss` schema. Runs as the owner, as part of the
 * migrate step: pg-boss creates or upgrades the tables, and the app role gets only what
 * running jobs needs. It can't change the tables or the schedule.
 */
import { PgBoss } from "pg-boss";
import { createDatabase } from "../db/client.js";

/** When each job runs, in UTC. The name is also that of its queue. */
const SCHEDULE = {
  /** Every night at 03:00. */
  retention: "0 3 * * *",
  /**
   * On the first of the month at 04:00. Not at midnight: a check that started in the last
   * minutes of the month belongs to it and may still be running.
   */
  snapshot: "0 4 1 * *",
};
export type JobName = keyof typeof SCHEDULE;
export const JOB_NAMES = Object.keys(SCHEDULE) as JobName[];

export async function setUpJobs(ownerUrl: string, appUrl: string): Promise<void> {
  const boss = new PgBoss({
    connectionString: ownerUrl,
    max: 1,
    supervise: false,
    schedule: false,
    registerInstance: false,
  });
  boss.on("error", (error) => console.error(error));
  await boss.start();
  try {
    for (const name of JOB_NAMES) {
      await boss.createQueue(name, { retryLimit: 5, retryDelay: 60, retryBackoff: true });
      // `once`: if nothing was running at that time, it runs when the API is next started.
      await boss.schedule(name, SCHEDULE[name], null, { tz: "UTC", missed: "once" });
    }
  } finally {
    await boss.stop();
  }
  await grantToApp(ownerUrl, decodeURIComponent(new URL(appUrl).username));
}

/** pg-boss's advice for a runtime role: https://pgboss.io/install (Runtime roles). */
async function grantToApp(ownerUrl: string, role: string): Promise<void> {
  const { sql, close } = createDatabase(ownerUrl, { maxConnections: 1 });
  try {
    await sql.begin(async (tx) => {
      const app = tx(role);
      await tx`grant usage on schema pgboss to ${app}`;
      await tx`grant select on all tables in schema pgboss to ${app}`;
      await tx`grant insert, update, delete on
        pgboss.job, pgboss.job_common, pgboss.job_dependency, pgboss.instance to ${app}`;
      await tx`grant insert, update on pgboss.queue to ${app}`;
      await tx`grant update on pgboss.schedule to ${app}`;
      await tx`grant update (cron_on, flow_on, reindex_on, monitor_backoff_on)
        on pgboss.version to ${app}`;
    });
  } finally {
    await close();
  }
}
