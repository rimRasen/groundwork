/**
 * Everything `pnpm demo` does before it starts the servers, in this order. Nothing that is
 * already there is changed or replaced: a second run, or a database somebody works in, only
 * gets what is missing. What it does with the database is passed in (database.ts).
 */
import { DEMO_PASSWORD } from "../scripts/demo-password.js";
import { DemoError } from "./settings.js";

/** `unfinished`: a run was interrupted while it wrote the history. */
export type HistoryState = "missing" | "unfinished" | "complete";
/** `ready`: a draft with exactly that text. `used`: none, or it was changed or submitted. */
export type SampleEmail = "ready" | "used" | "no_junior";
/** Why the database can't be used. `waiting` can pass by itself. */
export type Probe = "ready" | "waiting" | "refused" | "no_database";

export type Steps = {
  say: (line: string) => void;
  isPortTaken: (port: number) => Promise<boolean>;
  probe: () => Promise<Probe>;
  isDockerRunning: () => Promise<boolean>;
  sleep: (ms: number) => Promise<unknown>;
  migrate: () => Promise<void>;
  /** For firms from before people chose their own password. Returns for how many people. */
  acceptPasswords: () => Promise<number>;
  hasFirm: () => Promise<boolean>;
  seedFirm: () => Promise<void>;
  sampleEmail: () => Promise<SampleEmail>;
  addSampleEmail: () => Promise<void>;
  history: () => Promise<HistoryState>;
  seedHistory: () => Promise<void>;
};

export type Plan = { apiPort: number; webPort: number; rebuildHistory: boolean };

const DATABASE_LIMIT_MS = 60_000;
const BETWEEN_TRIES_MS = 1_000;

/** Returns whether the prepared email is there to start with. */
export async function prepare(steps: Steps, plan: Plan): Promise<{ hasSampleEmail: boolean }> {
  const { say } = steps;
  // First, because the rest takes a while.
  await refuseTakenPorts(steps, plan);
  await waitForDatabase(steps);

  say("Database: applying migrations.");
  await steps.migrate();
  if ((await steps.acceptPasswords()) > 0) {
    say("Demo people: they keep the demo password and need not choose their own.");
  }

  if (await steps.hasFirm()) {
    say("Demo firm: already there, left as it is. `pnpm seed firm` adds what is new in data/firm.");
  } else {
    say("Demo firm: creating its people, clients and playbook.");
    await steps.seedFirm();
  }

  // A new draft beside what Lena has. Somebody who was shown the demo before used up the last.
  const email = await steps.sampleEmail();
  if (email === "used") {
    say("Prepared email: adding it to Lena's work as a new draft.");
    await steps.addSampleEmail();
  } else {
    say(
      email === "ready"
        ? "Prepared email: already there."
        : "Prepared email: skipped, because Lena has no account here.",
    );
  }

  const history = await steps.history();
  if (history === "complete" && !plan.rebuildHistory) {
    say("Simulated firm: already there, left as it is. `pnpm demo --rebuild-history` replaces it.");
  } else {
    if (history === "unfinished") say("Simulated firm: an earlier run didn't finish it.");
    say("Simulated firm: writing months of work for five juniors. This takes 1 to 2 minutes.");
    await steps.seedHistory();
  }
  return { hasSampleEmail: email !== "no_junior" };
}

async function refuseTakenPorts({ isPortTaken }: Steps, { apiPort, webPort }: Plan) {
  if (apiPort === webPort) {
    throw new DemoError(`API_PORT and WEB_ORIGIN both use port ${apiPort}. Choose two ports.`);
  }
  const problems: string[] = [];
  if (await isPortTaken(apiPort)) {
    problems.push(`Port ${apiPort} (API) is taken. To use another: API_PORT=${apiPort + 1}`);
  }
  if (await isPortTaken(webPort)) {
    problems.push(
      `Port ${webPort} (web app) is taken. To use another: WEB_ORIGIN=http://localhost:${webPort + 1}`,
    );
  }
  if (problems.length === 0) return;
  throw new DemoError(
    [
      ...problems,
      "Maybe Groundwork is already running (`pnpm demo` or `pnpm dev`): then end that one with Ctrl+C.",
      "Otherwise put the setting in a file .env in the repository's folder and start again.",
      "Nothing was stopped or changed.",
    ].join("\n"),
  );
}

async function waitForDatabase(steps: Steps) {
  let waited = 0;
  for (;;) {
    const probe = await steps.probe();
    if (probe === "ready") return;
    if (probe === "refused") {
      throw new DemoError(
        [
          "The database runs, but refuses the user or password.",
          "Its users are created with its volume, by docker/db/init. If you changed a password in .env after that, change it back.",
        ].join("\n"),
      );
    }
    if (probe === "no_database") {
      throw new DemoError(
        "The database server runs, but has no database with that name. Check POSTGRES_DB, or the end of DATABASE_URL and DATABASE_OWNER_URL.",
      );
    }
    if (waited === 0) {
      if (!(await steps.isDockerRunning())) {
        throw new DemoError(
          [
            "The database doesn't answer, and Docker isn't running (or isn't installed).",
            "Start Docker Desktop, wait until it is ready, and then: docker compose up -d db",
          ].join("\n"),
        );
      }
      steps.say("Database: waiting until it answers.");
    }
    if (waited >= DATABASE_LIMIT_MS) {
      throw new DemoError(
        [
          "The database didn't answer for a minute.",
          "Was it started? docker compose up -d db",
          "What it says: docker compose logs db",
        ].join("\n"),
      );
    }
    await steps.sleep(BETWEEN_TRIES_MS);
    waited += BETWEEN_TRIES_MS;
  }
}

export type Ready = Pick<Plan, "apiPort" | "webPort"> & { live: boolean; hasSampleEmail: boolean };

/** What the person reads once both servers answer. */
export function readyMessage({ apiPort, webPort, live, hasSampleEmail }: Ready): string {
  const start = hasSampleEmail
    ? [
        "Start here: sign in as Lena, open the email “[LPG-FY27] Sales ledger” in My work and",
        "press “Check my work”. Then try Exercises, which need no AI at all.",
      ]
    : ["Start here: sign in as Lena and open Exercises, which need no AI at all."];
  const ai = live
    ? ["AI: live. What you write is sent to the model that your .env names."]
    : [
        `AI: saved answers, no API key needed.${hasSampleEmail ? " They fit the prepared email as it is." : ""} For text you`,
        "write or change, Groundwork still checks the rules that need no AI, and says that part of",
        "the check didn't work. Checking again won't complete it here. The mentor gives its hints,",
        "but can't answer what you type. Each time, “No saved LLM answer” appears below: expected.",
      ];
  return [
    "",
    `Groundwork is running: http://localhost:${webPort}   (API: http://localhost:${apiPort})`,
    "",
    "Sign in as",
    "  lena@quillmont.example       a junior in the demo firm",
    "  maya@quillmont.example       her manager",
    "  priya@quillmont.example      the admin, with the playbook",
    "  steady@simulated.example     a simulated junior with 6 months of progress",
    "  manager@simulated.example    the manager of five simulated juniors",
    `The password is the same for all of them: ${DEMO_PASSWORD}`,
    "",
    ...start,
    "",
    ...ai,
    "",
    "Ctrl+C ends both servers. The database keeps running: docker compose stop db",
    "",
  ].join("\n");
}
