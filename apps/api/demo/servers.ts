/**
 * Runs the API and the web app side by side and ends them together, also on Windows. They are
 * started with Node itself: a shell or pnpm in between would swallow the signal on Windows.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { connect } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { DemoError } from "./settings.js";

export type Server = {
  name: string;
  args: string[];
  cwd: string;
  /** Answers with a success once the server is ready. */
  url: string;
};

/** The API waits up to 20 seconds for a check that is still running. */
const STOP_LIMIT_MS = 25_000;
const START_LIMIT_MS = 60_000;

/** A connection says more than trying to listen: Windows lets two programs share a port. */
export async function isPortTaken(port: number): Promise<boolean> {
  const answers = (host: string) =>
    new Promise<boolean>((resolve) => {
      const socket = connect({ port, host });
      const end = (taken: boolean) => {
        socket.destroy();
        resolve(taken);
      };
      socket.once("connect", () => end(true));
      socket.once("error", () => end(false));
      socket.setTimeout(1_000, () => end(false));
    });
  return (await Promise.all(["127.0.0.1", "::1"].map(answers))).includes(true);
}

export function startServers(servers: Server[], env: NodeJS.ProcessEnv) {
  const running = new Map<ChildProcess, Promise<void>>();
  let isStopping = false;
  let reportDeath: (error: Error) => void = () => {};
  /** Rejects when a server ends that nobody asked to. */
  const died = new Promise<never>((_, reject) => {
    reportDeath = reject;
  });
  died.catch(() => {});

  for (const { name, args, cwd } of servers) {
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      // An open pipe, not nothing: Vite ends when its input ends.
      stdio: ["pipe", "inherit", "inherit"],
    });
    const ended = new Promise<void>((resolve) => {
      const end = (how: string) => {
        running.delete(child);
        if (!isStopping) reportDeath(new DemoError(`${name} ended by itself (${how}).`));
        resolve();
      };
      child.once("error", (error) => end(error.message));
      child.once("exit", (code, signal) => end(`${signal ?? `exit code ${code}`}`));
    });
    running.set(child, ended);
  }

  const answers = async (url: string) => {
    const deadline = Date.now() + START_LIMIT_MS;
    while (Date.now() < deadline) {
      if (isStopping) return;
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
      await res?.body?.cancel();
      if (res?.ok) return;
      await sleep(200);
    }
    throw new DemoError(`${url} didn't answer for a minute.`);
  };

  return {
    died,
    ready: () => Promise.race([died, Promise.all(servers.map(({ url }) => answers(url)))]),
    /**
     * Ends what still runs and waits for it. `told`: they got the same Ctrl+C from the
     * terminal, so on Windows they are already ending. Node can't send a signal there, it can
     * only end a process at once.
     */
    async stop(told: boolean, limitMs = STOP_LIMIT_MS) {
      isStopping = true;
      const all = [...running];
      if (!(told && process.platform === "win32")) {
        for (const [child] of all) child.kill("SIGTERM");
      }
      const everyone = Promise.all(all.map(([, ended]) => ended));
      const inTime = await Promise.race([
        everyone.then(() => true),
        sleep(limitMs, false, { ref: false }),
      ]);
      if (inTime) return;
      this.kill();
      await everyone;
    },
    /** At once, for a second Ctrl+C. */
    kill() {
      isStopping = true;
      for (const [child] of running) child.kill("SIGKILL");
    },
  };
}
