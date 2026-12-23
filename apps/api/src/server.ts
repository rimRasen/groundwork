/** Starts the API on Node. Run with `pnpm --filter @groundwork/api dev`. */
import { serve } from "@hono/node-server";
import { createAiClientFromSettings } from "./ai/client.js";
import { loadServerAiSettings } from "./ai/settings.js";
import { createApp } from "./app.js";
import { createAuth, createAuthDatabase } from "./auth/auth.js";
import { loadConfig } from "./config.js";
import { createDatabase, isDatabaseReachable } from "./db/client.js";
import { startJobs } from "./jobs/jobs.js";
import { runRetention } from "./work/retention.js";

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);
const authDatabase = createAuthDatabase(config.DATABASE_URL);
const app = createApp({
  checkDatabase: () => isDatabaseReachable(database.sql),
  db: database.db,
  auth: createAuth({
    db: authDatabase.db,
    secret: config.AUTH_SECRET,
    webOrigin: config.WEB_ORIGIN,
  }),
  ai: createAiClientFromSettings(loadServerAiSettings()),
});

const server = serve(
  {
    fetch: app.fetch,
    port: config.API_PORT,
  },
  (info) => console.log(`API listening on http://localhost:${info.port} (${config.APP_ENV})`),
);

const jobs = startJobs(config.DATABASE_URL, {
  retention: async () => {
    const { closed, cleared } = await runRetention(database.db, new Date());
    console.log(`Retention: closed ${closed} untouched items, cleared the text of ${cleared}`);
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    // Jobs first: a running one still needs the database.
    void jobs
      .stop()
      .finally(() => Promise.all([database.close(), authDatabase.close()]))
      .finally(() => process.exit(0));
  });
}
