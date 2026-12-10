import { describe, expect, it } from "vitest";
import en from "./en.json";

/** Every key path in a nested translation object, e.g. "health.state.ok". */
function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keys(child, prefix ? `${prefix}.${key}` : key),
  );
}

const locales = import.meta.glob<{ default: unknown }>("./*.json", { eager: true });

describe("translation files", () => {
  it("all have exactly the keys en.json has", () => {
    const expected = keys(en).sort();
    for (const [file, module] of Object.entries(locales)) {
      expect(keys(module.default).sort(), file).toEqual(expected);
    }
  });

  it("have no empty strings", () => {
    for (const [file, module] of Object.entries(locales)) {
      const flat = JSON.stringify(module.default);
      expect(flat, file).not.toContain('""');
    }
  });
});
