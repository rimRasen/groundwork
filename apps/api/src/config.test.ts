import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("uses defaults when nothing is set", () => {
    expect(loadConfig({})).toEqual({ APP_ENV: "dev", API_PORT: 8000 });
  });

  it("reads and converts values", () => {
    expect(loadConfig({ APP_ENV: "test", API_PORT: "9100" })).toEqual({
      APP_ENV: "test",
      API_PORT: 9100,
    });
  });

  it("refuses an invalid value and names it", () => {
    expect(() => loadConfig({ API_PORT: "not-a-port" })).toThrow(ConfigError);
    expect(() => loadConfig({ API_PORT: "not-a-port" })).toThrow(/API_PORT/);
  });
});
