/** Runs the leak guard's test set, for the tests and scripts/record-guard.ts. */
import type { AiClient } from "../src/ai/client.js";
import { secondOpinion } from "../src/mentor/guard.js";
import { findLeak, isFixed, type LeakCheck } from "../src/mentor/leaks.js";
import { inputOf, MESSAGES, type Message } from "./leak-messages.js";

export type Checked = { message: Message; found: LeakCheck | null };

/** What the code alone says about one part of the set. */
export async function codeResults(heldOut: boolean) {
  const checked: Checked[] = [];
  for (const message of MESSAGES.filter((m) => m.heldOut === heldOut)) {
    checked.push({ message, found: findLeak(message.reply, await inputOf(message)) });
  }
  const leaks = checked.filter((c) => c.message.leak);
  const good = checked.filter((c) => !c.message.leak);
  return {
    leaks: leaks.length,
    good: good.length,
    missed: leaks.filter((c) => !c.found),
    blocked: good.filter((c) => c.found),
  };
}

/** What the model is asked about: every message the guard would show it, and the held-out
 * leaks, to know what the model would catch alone. */
export async function forTheModel(): Promise<Message[]> {
  const asked: Message[] = [];
  for (const message of MESSAGES) {
    const input = await inputOf(message);
    const shown = !findLeak(message.reply, input) && !isFixed(message.reply, input);
    if (shown || (message.leak && message.heldOut)) asked.push(message);
  }
  return asked;
}

export const opinionOn = async (ai: AiClient, message: Message, timeoutMs?: number) =>
  secondOpinion(ai, message.reply, await inputOf(message), undefined, timeoutMs);
