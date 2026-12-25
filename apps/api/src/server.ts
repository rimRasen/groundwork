/** Starts the API on Node. Run with `pnpm --filter @groundwork/api dev`. */
import { serve } from "@hono/node-server";
import { createAiClientFromSettings } from "./ai/client.js";
import { loadServerAiSettings } from "./ai/settings.js";
import { createApp } from "./app.js";
import { createAuth, createAuthDatabase } from "./auth/auth.js";
import { createBackground } from "./background.js";
import { listensOn, loadConfig } from "./config.js";
import { createDatabase, isDatabaseReachable } from "./db/client.js";
import { runSnapshots } from "./evidence/snapshots.js";
import { startJobs } from "./jobs/jobs.js";
import { runRetention } from "./work/retention.js";

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);
const authDatabase = createAuthDatabase(config.DATABASE_URL);
const background = createBackground();
/** Longer than checks normally take. Those still running then end as failed, so the junior
 * can run them again at once. */
const SHUTDOWN_GRACE_MS = 20_000;
const app = createApp({
  checkDatabase: () => isDatabaseReachable(database.sql),
  db: database.db,
  auth: createAuth({
    db: authDatabase.db,
    secret: config.AUTH_SECRET,
    webOrigin: config.WEB_ORIGIN,
    limitTries: config.APP_ENV === "prod",
  }),
  ai: createAiClientFromSettings(loadServerAiSettings()),
  background,
  webOrigin: config.WEB_ORIGIN,
});

const server = serve(
  {
    fetch: app.fetch,
    port: config.API_PORT,
    ...listensOn(config),
  },
  (info) => console.log(`API listening on http://localhost:${info.port} (${config.APP_ENV})`),
);

const jobs = startJobs(config.DATABASE_URL, {
  retention: async () => {
    const { closed, cleared } = await runRetention(database.db, new Date());
    console.log(`Retention: closed ${closed} untouched items, cleared the text of ${cleared}`);
  },
  snapshot: async () => {
    const { written } = await runSnapshots(database.db, new Date());
    console.log(`Snapshots: wrote ${written} month-end numbers`);
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    // These first: what is running still needs the database.
    void Promise.allSettled([jobs.stop(), background.stop(SHUTDOWN_GRACE_MS)])
      .finally(() => Promise.all([database.close(), authDatabase.close()]))
      .finally(() => process.exit(0));
  });
}
