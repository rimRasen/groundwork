import { describe, expect, it } from "vitest";
import { ConfigError, listensOn, loadConfig } from "./config.js";

const DATABASE_URL = "postgres://app:secret@localhost:5433/groundwork";

describe("loadConfig", () => {
  it("uses defaults for optional settings", () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      APP_ENV: "dev",
      API_PORT: 8000,
      DATABASE_URL,
      WEB_ORIGIN: "http://localhost:5173",
      AUTH_SECRET: expect.any(String),
    });
  });

  it("refuses to sign production sessions with the development secret", () => {
    expect(() => loadConfig({ APP_ENV: "prod", DATABASE_URL })).toThrow(/AUTH_SECRET/);
    const AUTH_SECRET = "a-long-secret-made-for-this-test-only";
    expect(loadConfig({ APP_ENV: "prod", DATABASE_URL, AUTH_SECRET }).AUTH_SECRET).toBe(
      AUTH_SECRET,
    );
  });

  it("treats a blank line in .env as not set", () => {
    const blank = { API_PORT: "", WEB_ORIGIN: "", AUTH_SECRET: "" };
    expect(loadConfig({ DATABASE_URL, ...blank })).toEqual(loadConfig({ DATABASE_URL }));
    expect(() => loadConfig({ APP_ENV: "prod", DATABASE_URL, ...blank })).toThrow(/AUTH_SECRET/);
    expect(() => loadConfig({ DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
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

  it("answers this computer only, except in production", () => {
    const AUTH_SECRET = "a-long-secret-made-for-this-test-only";
    expect(listensOn(loadConfig({ DATABASE_URL }))).toEqual({ hostname: "localhost" });
    expect(listensOn(loadConfig({ APP_ENV: "test", DATABASE_URL }))).toEqual({
      hostname: "localhost",
    });
    expect(listensOn(loadConfig({ APP_ENV: "prod", DATABASE_URL, AUTH_SECRET }))).toEqual({});
  });

  it("requires a PostgreSQL DATABASE_URL", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: "mysql://x@localhost/db" })).toThrow(/DATABASE_URL/);
  });
});
