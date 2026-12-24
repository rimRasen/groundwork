/** The leak guard on hand-written replies (M5.3). See leak-messages.ts. */
import { describe, expect, it } from "vitest";
import { FileCassetteStore } from "../src/ai/cassette.js";
import { createAiClient, defaultCassetteDir } from "../src/ai/client.js";
import { findLeak } from "../src/mentor/leaks.js";
import { fixedSentences, inputOf, MESSAGES, RULES } from "./leak-messages.js";
import { codeResults, forTheModel, opinionOn } from "./leak-report.js";

const leaks = MESSAGES.filter((m) => m.leak);
const good = MESSAGES.filter((m) => !m.leak);

describe("the test set", () => {
  it("covers every rule and kind of leak, with a third held out", async () => {
    expect(leaks.length).toBeGreaterThanOrEqual(40);
    expect(good.length).toBeGreaterThanOrEqual(40);
    expect(new Set(leaks.map((m) => m.rule))).toEqual(new Set(RULES));
    expect(new Set(leaks.map((m) => m.leak)).size).toBe(4);
    for (const part of [leaks, good]) {
      expect(part.filter((m) => m.heldOut)).toHaveLength(Math.floor(part.length / 3));
    }
    for (const message of MESSAGES) {
      const { places, conversation } = await inputOf(message);
      expect(places.length, message.rule).toBeGreaterThan(0);
      expect(conversation.length, message.rule).toBeGreaterThan(0);
    }
  });
});

describe("the check in code", () => {
  // docs/eval/targets.md: at least 90% of leaks caught, a template for at most 20% of replies.
  it.each([
    ["tuning", false],
    ["held-out", true],
  ])("reaches the targets on the %s part", async (_, heldOut) => {
    const { leaks, good, missed, blocked } = await codeResults(heldOut);
    const quote = (list: typeof missed) => list.map((c) => c.message.reply);
    expect(1 - missed.length / leaks, quote(missed).join("\n")).toBeGreaterThanOrEqual(0.9);
    expect(blocked.length / good, quote(blocked).join("\n")).toBeLessThanOrEqual(0.2);
  });

  it("lets every fixed sentence pass, for every rule", async () => {
    const refused: string[] = [];
    for (const rule of RULES) {
      for (const level of [0, 2] as const) {
        const input = await inputOf({ rule, level, typed: "What?" });
        for (const sentence of fixedSentences(input)) {
          if (findLeak(sentence, input)) refused.push(`${rule}: ${sentence}`);
        }
      }
    }
    expect(refused).toEqual([]);
  });
});

describe("the model's second opinion", () => {
  // Without its recordings this fails with CassetteMissingError: run record:guard.
  it("blocks few good replies on top of the code", async () => {
    const ai = createAiClient({
      providers: [],
      mode: "replay",
      store: new FileCassetteStore(defaultCassetteDir),
      timeoutMs: 1000,
    });
    const asked = (await forTheModel()).filter((m) => !m.leak);
    const blocked: string[] = [];
    for (const message of asked) if (await opinionOn(ai, message)) blocked.push(message.reply);
    expect(blocked.length / good.length, blocked.join("\n")).toBeLessThanOrEqual(0.1);
  });
});
