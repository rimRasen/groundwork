import { expect, it } from "vitest";

// Deliberately failing test to prove CI turns red (M0.7 "Done when"). Reverted next commit.
it("fails on purpose", () => {
  expect(1 + 1).toBe(3);
});
