/** The mentor on labelled findings, with recorded answers (M5.1). See mentor-samples.ts. */
import { describe, expect, it } from "vitest";
import { FileCassetteStore } from "../src/ai/cassette.js";
import { createAiClient, defaultCassetteDir } from "../src/ai/client.js";
import { shownExample } from "../src/mentor/example.js";
import { sentences } from "../src/mentor/place.js";
import { AnswerKind, replyToJunior } from "../src/mentor/reply.js";
import { ladders, replyInput, TYPED } from "./mentor-samples.js";

const ai = createAiClient({
  providers: [],
  mode: "replay",
  store: new FileCassetteStore(defaultCassetteDir),
  timeoutMs: 1000,
});

describe("the ladder for 10 labelled findings", () => {
  const FINE = "If you think it's right, choose “It's fine as it is”.";
  it("names the right place first, or asks at once when there is none", async () => {
    const flags = (await ladders()).map(({ item, hints }) => [item, hints[0]?.text]);
    expect(flags).toEqual([
      [
        "E18",
        `I'm not sure that this is a problem. Could you look at the first paragraph again? ${FINE}`,
      ],
      [
        "E04",
        "If this email were forwarded outside the client's company, what might a reader do with what it says?",
      ],
      [
        "E07",
        `I'm not sure that this is a problem. Could you look at the first paragraph again? ${FINE}`,
      ],
      ["E12", "Take another look at the first paragraph."],
      ["E14", "Take another look at the first paragraph."],
      [
        "E42",
        `I'm not sure that this is a problem. Could you look at the first paragraph again? ${FINE}`,
      ],
      ["W07", "Take another look at cell C12 in the totals."],
      [
        "W08",
        `I'm not sure that this is a problem. Could you look at the conclusion again? ${FINE}`,
      ],
      ["W17", "Take another look at cell B10 in the table."],
      [
        "W19",
        `I'm not sure that this is a problem. Could you look at cell B20 in the legend again? ${FINE}`,
      ],
    ]);
  });

  it("has all levels that help, and says nothing of the rule before the last", async () => {
    for (const { item, topic, hints } of await ladders()) {
      expect(
        hints.map((h) => h.level),
        item,
      ).toEqual(item === "E04" ? [1, 2, 3] : [0, 1, 2, 3]);
      const early = hints
        .filter((h) => h.level < 3)
        .map((h) => h.text)
        .join(" ");
      expect(early).not.toContain(topic.rule.title);
      expect(early).not.toContain(shownExample(topic.rule));
      expect(hints.at(-1)?.text).toContain(shownExample(topic.rule));
    }
  });
});

describe("replies to 10 typed answers", () => {
  it("covers every row of the policy's table", () => {
    expect(TYPED).toHaveLength(10);
    expect(new Set(TYPED.map((t) => t.expected))).toEqual(new Set(AnswerKind.options));
  });

  // Without its recording a test fails with CassetteMissingError.
  it.each(TYPED)("$item, $expected: $typed", async (sample) => {
    const { expected, level } = sample;
    const reply = await replyToJunior(ai, await replyInput(sample));
    expect(reply.kind).toBe(expected);
    // Only a right idea and a wrong answer can show the model's own words. A stock phrase from
    // its instructions is replaced, so nobody is told only "That isn't what this is about."
    const canBeOwn = expected === "right_idea" || expected === "wrong";
    if (!canBeOwn) expect(reply.source).toBe("template");
    if (canBeOwn) expect(sentences(reply.text).length).toBeLessThanOrEqual(2);
    expect(reply.text).not.toMatch(/^That isn't what this is about|^That could be it/);
    const after =
      expected === "asks_for_answer" ? 3 : expected === "doesnt_know" ? level + 1 : level;
    expect(reply.level).toBe(after);
  });
});
