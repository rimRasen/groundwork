/**
 * What `pnpm demo` runs with (M10.1). A fresh clone has no .env, so the database addresses
 * default to what docker-compose.yml creates. That is safe only here: the demo refuses
 * production and any database that isn't on this computer, because its password is public.
 */
import { buildProviders } from "../src/ai/providers.js";
import { loadAiSettings } from "../src/ai/settings.js";
import { loadConfig } from "../src/config.js";

type Env = Record<string, string | undefined>;

/** Something the person at the terminal can solve. Its message says how. */
export class DemoError extends Error {
  override readonly name = "DemoError";
}

export type DemoSettings = {
  /** For everything the demo starts. */
  env: Env;
  ownerUrl: string;
  appUrl: string;
  apiPort: number;
  webPort: number;
  /** Whether a real model answers. Otherwise saved answers are replayed. */
  live: boolean;
};

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function demoSettings(env: Env): DemoSettings {
  // A blank line in .env means "not set", as everywhere.
  const given: Env = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  if (given.APP_ENV === "prod") {
    throw new DemoError("The demo is not for production: its password is public (APP_ENV=prod).");
  }
  const { ownerUrl, appUrl } = databaseUrls(given);
  const config = loadConfig({ ...given, DATABASE_URL: appUrl });
  const web = new URL(config.WEB_ORIGIN);
  if (web.protocol !== "http:" || web.hostname !== "localhost") {
    throw new DemoError(
      `The demo's web app runs at http://localhost, but WEB_ORIGIN is ${config.WEB_ORIGIN}. Leave it out, or use http://localhost:<port>.`,
    );
  }
  const live = canAskModel(given);
  const apiPort = config.API_PORT;
  return {
    ...{ ownerUrl, appUrl, apiPort, live },
    webPort: Number(web.port || 80),
    env: {
      ...env,
      DATABASE_OWNER_URL: ownerUrl,
      DATABASE_URL: appUrl,
      BACKEND_URL: `http://localhost:${apiPort}`,
      // Always said: without a model the API would try to reach one and fail.
      LLM_MODE: live ? "live" : "replay",
    },
  };
}

/** Only when .env asks for it and names a model that can be reached. */
function canAskModel(env: Env): boolean {
  if (env.LLM_MODE !== "live") return false;
  return buildProviders(loadAiSettings(env)).providers.length > 0;
}

function databaseUrls(env: Env) {
  const { DATABASE_OWNER_URL: owner, DATABASE_URL: app } = env;
  if (!owner !== !app) {
    // A default for the other one could be a different database.
    const missing = owner ? "DATABASE_URL" : "DATABASE_OWNER_URL";
    throw new DemoError(`${missing} is not set, but the other database address is. Set both.`);
  }
  const urls = {
    ownerUrl:
      owner ??
      composeUrl(env, env.POSTGRES_USER ?? "groundwork", env.POSTGRES_PASSWORD ?? "groundwork"),
    appUrl:
      app ??
      composeUrl(env, env.APP_DB_USER ?? "groundwork_app", env.APP_DB_PASSWORD ?? "groundwork_app"),
  };
  for (const url of Object.values(urls)) {
    if (!URL.canParse(url) || !LOCAL_HOSTS.includes(new URL(url).hostname)) {
      // Not the address itself: it holds a password.
      throw new DemoError(
        "The demo only uses a database on this computer, because its password is public. DATABASE_URL and DATABASE_OWNER_URL must point to localhost.",
      );
    }
  }
  return urls;
}

/** The names and defaults of docker-compose.yml. */
function composeUrl(env: Env, user: string, password: string): string {
  const who = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  const database = encodeURIComponent(env.POSTGRES_DB ?? "groundwork");
  return `postgres://${who}@localhost:${env.POSTGRES_PORT ?? "5433"}/${database}`;
}
