import { describe, expect, it } from "vitest";
import { amount, monthAndYear, monthName, utcDay, whenChanged } from "./dates";
import i18n from "./i18n";

describe("whenChanged", () => {
  const now = new Date(2026, 0, 1, 0, 30);
  it.each([
    [new Date(2026, 0, 1, 0, 5), "Today, 00:05"],
    [new Date(2025, 11, 31, 23, 59), "Yesterday, 23:59"],
    [new Date(2025, 11, 30, 23, 59), "30 December 2025"],
  ])("%s", (moment, text) => {
    expect(whenChanged(i18n.t, moment.toISOString(), now)).toBe(text);
  });
});

describe("amount", () => {
  it.each([
    [6480, "6,480"],
    [-1200.05, "-1,200.05"],
    [0.1 + 0.2, "0.3"],
    [0, "0"],
  ])("%d", (value, text) => {
    expect(amount(value)).toBe(text);
  });
});

describe("days and months from the API, in UTC whatever the reader's time zone", () => {
  it("utcDay", () => expect(utcDay("2026-12-01")).toBe("1 December"));
  it("monthAndYear", () => expect(monthAndYear("2026-09")).toBe("September 2026"));
  it("monthName", () => {
    expect(monthName("2026-09")).toBe("September");
    expect(monthName("2026-09", "short")).toMatch(/^Sept?$/);
  });
});
