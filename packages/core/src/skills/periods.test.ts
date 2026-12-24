import { describe, expect, it } from "vitest";
import { addMonths, dayOf, lastDays, lastFinishedMonth, wholeMonths } from "./periods.js";

const at = (moment: string) => new Date(moment);

describe("periods", () => {
  it("the last 90 days have today as the 90th, as in the mock-up", () => {
    const window = { from: "2026-09-10", to: "2026-12-08" };
    expect(lastDays(at("2026-12-08T00:00:00.000Z"), 90)).toEqual(window);
    expect(lastDays(at("2026-12-08T23:59:59.999Z"), 90)).toEqual(window);
    expect(lastDays(at("2028-03-01T12:00:00Z"), 2)).toEqual({
      from: "2028-02-29",
      to: "2028-03-01",
    });
  });

  it("days and months are in UTC, wherever the server is", () => {
    expect(dayOf(at("2026-12-01T00:30:00+02:00"))).toBe("2026-11-30");
  });

  it.each([
    ["2026-12-01T00:00:00.000Z", "2026-11"],
    ["2026-12-31T23:59:59.999Z", "2026-11"],
    ["2027-01-01T00:00:00.000Z", "2026-12"],
  ])("at %s the last finished month is %s", (now, month) => {
    expect(lastFinishedMonth(at(now))).toBe(month);
  });

  it("counts months across years", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-02", -5)).toBe("2025-09");
    expect(addMonths("2026-02", 0)).toBe("2026-02");
  });

  it("a month ends with its last day, also in February", () => {
    expect(wholeMonths("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(wholeMonths("2027-12", "2028-02")).toEqual({ from: "2027-12-01", to: "2028-02-29" });
  });
});
