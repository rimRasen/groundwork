import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.js";

const DATABASE_URL = "postgres://app:secret@localhost:5433/groundwork";

describe("loadConfig", () => {
  it("uses defaults for optional settings", () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({ APP_ENV: "dev", API_PORT: 8000, DATABASE_URL });
  });

  it("reads and converts values", () => {
    expect(loadConfig({ APP_ENV: "test", API_PORT: "9100", DATABASE_URL })).toMatchObject({
      APP_ENV: "test",
      API_PORT: 9100,
    });
  });

  it("refuses an invalid value and names it", () => {
    expect(() => loadConfig({ API_PORT: "not-a-port", DATABASE_URL })).toThrow(ConfigError);
    expect(() => loadConfig({ API_PORT: "not-a-port", DATABASE_URL })).toThrow(/API_PORT/);
  });

  it("requires a PostgreSQL DATABASE_URL", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: "mysql://x@localhost/db" })).toThrow(/DATABASE_URL/);
  });
});
