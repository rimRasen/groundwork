/**
 * Work that goes on after a request was answered (M4.5: the model's part of a check). It
 * runs in this process and isn't kept anywhere: if the process dies, the check counts as
 * failed after two minutes and the junior runs it again. That is why it needs no queue.
 */
import { reasonOf } from "./errors.js";

export type Background = ReturnType<typeof createBackground>;

export function createBackground() {
  const running = new Set<Promise<void>>();
  const stopping = new AbortController();

  /** Resolves when nothing is running, also not what was added in the meantime. */
  const idle = async () => {
    while (running.size > 0) await Promise.all(running);
  };

  return {
    idle,
    /** Never throws and never rejects: an error is logged under the name. */
    run(name: string, task: (stopping: AbortSignal) => Promise<void>): void {
      const work = task(stopping.signal)
        .catch((error) => console.error(`${name}: ${reasonOf(error)}`))
        .finally(() => running.delete(work));
      running.add(work);
    },
    /** Lets the work finish. After the grace period it is told to stop, and waited for. */
    async stop(graceMs: number): Promise<void> {
      const timer = setTimeout(() => stopping.abort(), graceMs);
      await idle();
      clearTimeout(timer);
    },
  };
}
