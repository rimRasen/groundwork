import { describe, expect, it } from "vitest";
import { lookBack, outcomeOf, standingOf, type Thread } from "./conversations";
import type { CheckView, Finding } from "./use-check";

const thread = (part: Partial<Thread> = {}): Thread => ({
  id: "a",
  state: "open",
  kind: "problem",
  level: 0,
  nextLevel: 1,
  exampleFirst: false,
  pending: false,
  outcome: null,
  dispute: null,
  messages: [],
  section: null,
  rule: null,
  ...part,
});
const said = (id: string, minute: number, author: "mentor" | "junior" = "mentor") => ({
  id,
  author,
  level: 0,
  source: "template" as const,
  text: id,
  createdAt: new Date(2026, 11, 8, 10, minute).toISOString(),
});
const finding = (id: string, threadId: string): Finding => ({
  id,
  threadId,
  kind: "problem",
  location: "email.body",
  span: null,
  quote: null,
});
const view = (threads: Thread[], findings: Finding[] = [], checkId = "check") =>
  ({ checkId, status: "done", threads, findings }) as unknown as CheckView;

describe("what a finding's mark does", () => {
  it.each([
    ["is open", {}, "asks"],
    ["waits", { state: "waiting" }, "waits"],
    ["showed the example", { state: "closed", outcome: "revealed" }, "asks"],
    ["was short on time", { state: "closed", outcome: "short_on_time" }, "asks"],
    ["was submitted as it was", { state: "closed", outcome: "overridden" }, "asks"],
    ["is fine as it is", { state: "closed", outcome: "fine_as_it_is" }, "settled"],
    ["is disputed", { state: "disputed", dispute: "open" }, "disputed"],
    // It keeps its outcome while an admin decides, also when the problem comes back.
    [
      "closed, then disputed",
      { state: "closed", outcome: "revealed", dispute: "open" },
      "disputed",
    ],
    [
      "fine, then disputed",
      { state: "closed", outcome: "fine_as_it_is", dispute: "open" },
      "settled",
    ],
  ] as const)("when its conversation %s", (_, part, standing) => {
    expect(standingOf(thread(part))).toBe(standing);
  });

  it("asks when there is no conversation: a check from before they existed", () => {
    expect(standingOf(undefined)).toBe("asks");
  });
});

describe("how a closed conversation is called", () => {
  const shown = thread({ state: "closed", outcome: "short_on_time", level: 3 });
  it("says that the example was shown until a check no longer finds the problem", () => {
    expect(outcomeOf(shown, true)).toBe("shown");
    expect(outcomeOf({ ...shown, pending: true }, false)).toBe("shown");
    expect(outcomeOf(shown, false)).toBe("fixed");
  });
  it.each([
    ["fixed_after_question", "fixed"],
    ["fine_as_it_is", "fine"],
    ["overridden", "asItWas"],
  ] as const)("%s", (outcome, name) => {
    expect(outcomeOf(thread({ state: "closed", outcome }), false)).toBe(name);
  });
});

describe("what is remembered from one answer to the next", () => {
  it("keeps numbers while the API's order changes, and gives new ones the next", () => {
    const [a, b] = [thread({ id: "a" }), thread({ id: "b" })];
    const first = lookBack(undefined, view([a, b]));
    expect([first.numbers.get("a"), first.numbers.get("b")]).toEqual([1, 2]);
    const closed = thread({ id: "a", state: "closed", outcome: "revealed" });
    const next = lookBack(first, view([b, thread({ id: "c" }), closed]));
    expect(["a", "b", "c"].map((id) => next.numbers.get(id))).toEqual([1, 2, 3]);
  });

  it("starts with the order in which they opened, so a reload changes little", () => {
    const closed = thread({ id: "a", state: "closed", messages: [said("1", 1)] });
    const open = thread({ id: "b", messages: [said("2", 2)] });
    const waiting = thread({ id: "c", state: "waiting" });
    const { numbers } = lookBack(undefined, view([open, waiting, closed]));
    expect(["a", "b", "c"].map((id) => numbers.get(id))).toEqual([1, 2, 3]);
  });

  it("remembers where a problem was while a new check hasn't found it", () => {
    const first = lookBack(undefined, view([thread()], [finding("1", "a")]));
    const next = lookBack(first, view([thread({ pending: true })], [], "next"));
    expect(next.places.get("a")?.map(({ id }) => id)).toEqual(["1"]);
    const last = lookBack(next, view([thread()], [finding("2", "a")], "last"));
    expect(last.places.get("a")?.map(({ id }) => id)).toEqual(["2"]);
  });

  it("names the mentor's new messages, never the junior's", () => {
    const first = lookBack(undefined, view([thread({ messages: [said("old", 1)] })]));
    const messages = [said("old", 1), said("mine", 2, "junior"), said("new", 3)];
    const next = lookBack(first, view([thread({ messages })]));
    expect(next.news).toEqual([{ threadId: "a", text: "new" }]);
  });
});
