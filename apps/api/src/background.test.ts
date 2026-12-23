import { DrizzleQueryError } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { createBackground } from "./background.js";
import { reasonOf } from "./errors.js";

it("logs work that fails, and goes on", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const background = createBackground();
  background.run("check 1", () => Promise.reject(new Error("no database")));
  await background.idle();
  expect(log).toHaveBeenCalledExactlyOnceWith("check 1: Error: no database");
  log.mockRestore();
});

it("waits for running work when it stops, without telling it to stop", async () => {
  const background = createBackground();
  let finish = () => {};
  let stopping: AbortSignal | undefined;
  let stored = false;
  background.run("check 1", async (signal) => {
    stopping = signal;
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    stored = true;
  });
  const stopped = background.stop(60_000);
  finish();
  await stopped;
  expect(stored).toBe(true);
  expect(stopping?.aborted).toBe(false);
});

it("tells work to stop after the grace period, and still waits until it has stored", async () => {
  const background = createBackground();
  let stored = false;
  background.run("check 1", async (stopping) => {
    await new Promise((resolve) => stopping.addEventListener("abort", resolve));
    await Promise.resolve();
    stored = true;
  });
  await background.stop(0);
  expect(stored).toBe(true);
});

it("keeps the values of a failed query out of the log", () => {
  const cause = Object.assign(new Error("duplicate key"), { code: "23505" });
  const error = new DrizzleQueryError("insert into findings", ["Dear Ben, secret"], cause);
  expect(error.message).toContain("secret");
  expect(reasonOf(error)).toBe("failed query (23505)");
});
