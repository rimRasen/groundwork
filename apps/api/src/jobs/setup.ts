/**
 * The job queue's tables, in their own `pgboss` schema. Runs as the owner, as part of the
 * migrate step: pg-boss creates or upgrades the tables, and the app role gets only what
 * running jobs needs. It can't change the tables or the schedule.
 */
import { PgBoss } from "pg-boss";
import { createDatabase } from "../db/client.js";

export const RETENTION_QUEUE = "retention";
/** Every night at 03:00 UTC. */
const RETENTION_CRON = "0 3 * * *";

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
    await boss.createQueue(RETENTION_QUEUE, {
      retryLimit: 5,
      retryDelay: 60,
      retryBackoff: true,
    });
    // `once`: if nothing was running at 03:00, the job runs when the API is next started.
    await boss.schedule(RETENTION_QUEUE, RETENTION_CRON, null, { tz: "UTC", missed: "once" });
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
