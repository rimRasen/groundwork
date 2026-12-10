/** Starts the API on Node. Run with `pnpm --filter @groundwork/api dev`. */
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();

serve({ fetch: createApp().fetch, port: config.API_PORT }, (info) => {
  console.log(`API listening on http://localhost:${info.port} (${config.APP_ENV})`);
});
