/** Starts the API on Node. Run with `pnpm --filter @groundwork/api dev`. */
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDatabase, isDatabaseReachable } from "./db/client.js";

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);

const server = serve(
  {
    fetch: createApp({ checkDatabase: () => isDatabaseReachable(database.sql) }).fetch,
    port: config.API_PORT,
  },
  (info) => console.log(`API listening on http://localhost:${info.port} (${config.APP_ENV})`),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    void database.close().finally(() => process.exit(0));
  });
}
