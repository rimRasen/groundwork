/**
 * Runs the background jobs inside the API process. pg-boss only decides when; what a job
 * does is a plain function passed in. It connects as the app role, and `setup.ts` has made
 * its tables beforehand. With several API processes, each job still runs in one of them.
 */
import { PgBoss } from "pg-boss";
import { logError } from "../errors.js";
import { JOB_NAMES, type JobName } from "./setup.js";

export type Jobs = Record<JobName, () => Promise<void>>;

export function startJobs(url: string, jobs: Jobs, onError: (error: unknown) => void = logError) {
  const boss = new PgBoss({ connectionString: url, max: 2, migrate: false, createSchema: false });
  boss.on("error", onError);
  boss.on("warning", ({ message }) => console.warn(`Background jobs: ${message}`));

  const started = (async () => {
    // Waits for a database that is not up or migrated yet, up to 30 seconds between tries.
    await boss.start({ attempts: 100 });
    for (const name of JOB_NAMES) {
      await boss.work(name, async () => {
        try {
          await jobs[name]();
        } catch (error) {
          onError(error);
          // pg-boss stores the error with the job, and a database error can quote a row.
          throw new Error(`${name} failed; the API log has the details`);
        }
      });
    }
  })();
  // The API keeps answering without its jobs, like it does without its database.
  started.catch((error) => {
    onError(new Error("Background jobs are not running. Was `pnpm db:migrate` run?"));
    onError(error);
  });

  return {
    /** Resolves when jobs can run. */
    started,
    /** Lets a running job finish, for at most five seconds. */
    stop: () => boss.stop({ timeout: 5000 }),
  };
}
