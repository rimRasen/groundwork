/** The leak guard on hand-written replies (M5.3). See leak-messages.ts. */
import { describe, expect, it } from "vitest";
import { inputOf, MESSAGES, RULES } from "./leak-messages.js";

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
