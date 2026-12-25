/** The order of the steps, what is skipped, and what the person reads. */
import { describe, expect, it } from "vitest";
import { DEMO_PASSWORD } from "../scripts/demo-password.js";
import { type Probe, prepare, readyMessage, type Steps } from "./prepare.js";

const PLAN = { apiPort: 8000, webPort: 5173, rebuildHistory: false };

/** An empty database that answers at once, unless the test says otherwise. */
function fake(changes: Partial<Steps> = {}, probes: Probe[] = []) {
  const done: string[] = [];
  const said: string[] = [];
  const step = (name: string) => async () => void done.push(name);
  const steps: Steps = {
    say: (line) => said.push(line),
    isPortTaken: async () => false,
    probe: async () => probes.shift() ?? "ready",
    isDockerRunning: async () => true,
    sleep: async () => {},
    migrate: step("migrate"),
    acceptPasswords: async () => 0,
    hasFirm: async () => false,
    seedFirm: step("firm"),
    sampleEmail: async () => "used",
    addSampleEmail: step("email"),
    history: async () => "missing",
    seedHistory: step("history"),
    ...changes,
  };
  return { steps, done, text: () => said.join("\n") };
}
const complete: Partial<Steps> = {
  hasFirm: async () => true,
  sampleEmail: async () => "ready",
  history: async () => "complete",
};

describe("preparing the demo", () => {
  it("fills an empty database, in this order", async () => {
    const { steps, done } = fake();
    expect(await prepare(steps, PLAN)).toEqual({ hasSampleEmail: true });
    expect(done).toEqual(["migrate", "firm", "email", "history"]);
  });

  it("changes nothing the second time, and says so", async () => {
    const { steps, done, text } = fake(complete);
    expect(await prepare(steps, PLAN)).toEqual({ hasSampleEmail: true });
    expect(done).toEqual(["migrate"]);
    expect(text()).toContain("Demo firm: already there, left as it is.");
    expect(text()).toContain("Prepared email: already there.");
    expect(text()).toContain("Simulated firm: already there, left as it is.");
    expect(text()).toContain("--rebuild-history");
  });

  it("lets people from before keep the demo password, without writing anything again", async () => {
    const { steps, done, text } = fake(complete);
    const acceptPasswords = async () => done.push("passwords");
    await prepare({ ...steps, acceptPasswords }, PLAN);
    expect(done).toEqual(["migrate", "passwords"]);
    expect(text()).toContain("Demo people: they keep the demo password");
  });

  it("adds the prepared email again once somebody used it", async () => {
    const { steps, done } = fake({ ...complete, sampleEmail: async () => "used" });
    expect(await prepare(steps, PLAN)).toEqual({ hasSampleEmail: true });
    expect(done).toEqual(["migrate", "email"]);
  });

  it("goes on without the prepared email when its junior was deleted", async () => {
    const { steps, done, text } = fake({ ...complete, sampleEmail: async () => "no_junior" });
    expect(await prepare(steps, PLAN)).toEqual({ hasSampleEmail: false });
    expect(done).toEqual(["migrate"]);
    expect(text()).toContain("Prepared email: skipped");
  });

  it("replaces the simulated firm only when asked", async () => {
    const { steps, done } = fake(complete);
    await prepare(steps, { ...PLAN, rebuildHistory: true });
    expect(done).toEqual(["migrate", "history"]);
  });

  it("writes a history again that was interrupted", async () => {
    const { steps, done, text } = fake({ ...complete, history: async () => "unfinished" });
    await prepare(steps, PLAN);
    expect(done).toEqual(["migrate", "history"]);
    expect(text()).toContain("didn't finish");
  });

  it("stops before anything else when a port is taken", async () => {
    const { steps, done } = fake({ isPortTaken: async (port) => port === 5173 });
    const error = await prepare(steps, PLAN).catch((e: Error) => e.message);
    expect(error).toContain("Port 5173 (web app) is taken");
    expect(error).toContain("WEB_ORIGIN=http://localhost:5174");
    expect(error).not.toContain("8000");
    expect(error).toContain("Nothing was stopped or changed.");
    expect(done).toEqual([]);
    await expect(prepare(fake().steps, { ...PLAN, webPort: 8000 })).rejects.toThrow("two ports");
  });
});

describe("waiting for the database", () => {
  it("goes on once it answers", async () => {
    const { steps, done, text } = fake({}, ["waiting", "waiting", "waiting"]);
    await prepare(steps, PLAN);
    expect(done[0]).toBe("migrate");
    expect(text().match(/waiting until it answers/g)).toHaveLength(1);
  });

  it("says at once that Docker isn't running", async () => {
    const { steps, done } = fake({ isDockerRunning: async () => false }, ["waiting"]);
    await expect(prepare(steps, PLAN)).rejects.toThrow("Start Docker Desktop");
    expect(done).toEqual([]);
  });

  it("gives up after a minute", async () => {
    let waited = 0;
    const { steps, done } = fake({
      probe: async () => "waiting",
      sleep: async (ms) => {
        waited += ms;
      },
    });
    await expect(prepare(steps, PLAN)).rejects.toThrow("docker compose up -d db");
    expect(waited).toBe(60_000);
    expect(done).toEqual([]);
  });

  it.each([
    ["refused", "refuses the user or password"],
    ["no_database", "no database with that name"],
  ] as const)("doesn't wait for what won't change: %s", async (probe, message) => {
    let waited = 0;
    const { steps } = fake({ probe: async () => probe, sleep: async () => void waited++ });
    await expect(prepare(steps, PLAN)).rejects.toThrow(message);
    expect(waited).toBe(0);
  });
});

describe("what the person reads at the end", () => {
  const ready = { apiPort: 8000, webPort: 5173, live: false, hasSampleEmail: true };

  it("has the address and the people to sign in as", () => {
    const text = readyMessage(ready);
    expect(text).toContain("http://localhost:5173");
    for (const who of ["lena@", "maya@", "priya@", "steady@", "manager@"]) {
      expect(text).toContain(who);
    }
    expect(text).toContain(`all of them: ${DEMO_PASSWORD}`);
  });

  it("names the prepared email only when it is there", () => {
    expect(readyMessage(ready)).toContain("Sales ledger");
    expect(readyMessage({ ...ready, hasSampleEmail: false })).not.toContain("Sales ledger");
  });

  it("says what saved answers can't do, or that a real model reads along", () => {
    expect(readyMessage(ready)).toContain("part of\nthe check didn't work");
    expect(readyMessage({ ...ready, live: true })).toContain("is sent to the model");
  });
});
