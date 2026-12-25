/**
 * The local demo in one command (M10.1), from the repository root:
 *   docker compose up -d db && pnpm demo
 *   pnpm demo --rebuild-history   writes the simulated firm again, for the months until now
 * Needs no .env and no API key. Safe to run again: what is there stays (prepare.ts).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { acceptDemoPasswords } from "../scripts/demo-people.js";
import { ConfigError } from "../src/config.js";
import { createDatabase } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { reasonOf } from "../src/errors.js";
import {
  addSampleEmail,
  hasFirm,
  historyState,
  probeDatabase,
  sampleEmailState,
} from "./database.js";
import { prepare, readyMessage } from "./prepare.js";
import { isPortTaken, startServers } from "./servers.js";
import { DemoError, demoSettings } from "./settings.js";

const folder = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const api = folder("..");
const web = folder("../../web");
const say = (line: string) => console.log(line);

function options() {
  try {
    return parseArgs({ options: { "rebuild-history": { type: "boolean", default: false } } });
  } catch {
    throw new DemoError("usage: pnpm demo [--rebuild-history]");
  }
}

/** Whether a command ends well. Shows its output only when it is the point. */
function run(command: string, args: string[], env: NodeJS.ProcessEnv, stdio: "inherit" | "ignore") {
  return new Promise<boolean>((resolve) => {
    const child = spawn(command, args, { cwd: api, env, stdio });
    child.once("error", () => resolve(false));
    child.once("exit", (code) => resolve(code === 0));
  });
}

/** Docker's own answer can take long while it starts. */
const isDockerRunning = () =>
  Promise.race([
    run("docker", ["version", "--format", "{{.Server.Version}}"], process.env, "ignore"),
    sleep(15_000, false, { ref: false }),
  ]);

async function main() {
  const { values } = options();
  // Not with Node's own option, which reports a missing file: here that is the normal case.
  const envFile = folder("../../../.env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const settings = demoSettings(process.env);
  const { ownerUrl, appUrl, apiPort, webPort, live } = settings;
  const env = settings.env as NodeJS.ProcessEnv;
  const seed = async (what: string) => {
    const done = await run(
      process.execPath,
      ["--import", "tsx", "scripts/seed.ts", what],
      env,
      "inherit",
    );
    if (!done) {
      throw new DemoError(`\`pnpm seed ${what}\` failed; its error is above. Nothing was started.`);
    }
  };

  // Connects only when it is first used, so after the database answered.
  const owner = createDatabase(ownerUrl, { maxConnections: 1 });
  const app = createDatabase(appUrl, { maxConnections: 1 });
  let hasSampleEmail: boolean;
  try {
    ({ hasSampleEmail } = await prepare(
      {
        ...{ say, sleep, isPortTaken, isDockerRunning },
        probe: () => probeDatabase(ownerUrl, appUrl),
        migrate: () => runMigrations(ownerUrl, appUrl),
        acceptPasswords: () => acceptDemoPasswords(owner.db),
        hasFirm: () => hasFirm(owner.db),
        seedFirm: () => seed("firm"),
        sampleEmail: () => sampleEmailState(owner.db),
        addSampleEmail: async () => void (await addSampleEmail(owner.db, app.db)),
        history: () => historyState(owner.db),
        seedHistory: () => seed("history"),
      },
      { apiPort, webPort, rebuildHistory: values["rebuild-history"] },
    ));
  } finally {
    await Promise.all([owner.close(), app.close()]);
  }

  say("Starting the API and the web app.");
  const servers = startServers(
    [
      {
        name: "The API",
        args: ["--import", "tsx", "src/server.ts"],
        cwd: api,
        url: `http://localhost:${apiPort}/health`,
      },
      {
        name: "The web app",
        // Without clearing the screen, which would take the lines above with it.
        args: ["node_modules/vite/bin/vite.js", "--port", `${webPort}`, "--clearScreen", "false"],
        cwd: web,
        url: `http://localhost:${webPort}/`,
      },
    ],
    env,
  );
  let isEnding = false;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      if (isEnding) return servers.kill();
      isEnding = true;
      say("\nEnding both servers. Ctrl+C again ends them at once.");
      void servers.stop(true).then(() => {
        say("Both servers have ended. The database still runs: docker compose stop db");
        process.exit(0);
      });
    });
  }
  try {
    await servers.ready();
    if (!isEnding) say(readyMessage({ apiPort, webPort, live, hasSampleEmail }));
    await servers.died;
  } catch (error) {
    await servers.stop(false);
    throw error;
  }
}

main().catch((error) => {
  // Only the reason: a failed query's message lists what was sent.
  const isExpected = error instanceof DemoError || error instanceof ConfigError;
  console.error(`\n${isExpected ? error.message : reasonOf(error)}`);
  process.exit(1);
});
