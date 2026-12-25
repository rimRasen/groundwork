import { describe, expect, it } from "vitest";
import { demoSettings } from "./settings.js";

const OWNER = "postgres://groundwork:groundwork@localhost:5433/groundwork";
const APP = "postgres://groundwork_app:groundwork_app@localhost:5433/groundwork";

describe("what the demo runs with", () => {
  it("needs nothing in a fresh clone", () => {
    const settings = demoSettings({});
    expect(settings).toMatchObject({ ownerUrl: OWNER, appUrl: APP, apiPort: 8000, webPort: 5173 });
    expect(settings.live).toBe(false);
    expect(settings.env).toMatchObject({
      ...{ DATABASE_OWNER_URL: OWNER, DATABASE_URL: APP },
      ...{ BACKEND_URL: "http://localhost:8000", LLM_MODE: "replay" },
    });
  });

  it("follows the settings that docker compose reads, and a blank line is not one", () => {
    const { ownerUrl, appUrl } = demoSettings({
      ...{ POSTGRES_PORT: "6000", POSTGRES_DB: "other", POSTGRES_USER: "me" },
      ...{ POSTGRES_PASSWORD: "p@ss/word", APP_DB_PASSWORD: "", DATABASE_URL: "" },
    });
    expect(ownerUrl).toBe("postgres://me:p%40ss%2Fword@localhost:6000/other");
    expect(appUrl).toBe("postgres://groundwork_app:groundwork_app@localhost:6000/other");
  });

  it("uses other ports for all that needs them", () => {
    const { apiPort, webPort, env } = demoSettings({
      ...{ API_PORT: "8100", WEB_ORIGIN: "http://localhost:5200", KEPT: "yes" },
    });
    expect([apiPort, webPort]).toEqual([8100, 5200]);
    expect(env).toMatchObject({ BACKEND_URL: "http://localhost:8100", KEPT: "yes" });
  });

  it("asks a model only when .env says live and names one it can reach", () => {
    const gemini = { GEMINI_API_KEY: "not-a-key", GEMINI_MODEL: "some-model" };
    const modeOf = (env: Record<string, string>) => demoSettings(env).env.LLM_MODE;
    expect(modeOf({ LLM_MODE: "live", ...gemini })).toBe("live");
    expect(modeOf(gemini)).toBe("replay");
    expect(modeOf({ LLM_MODE: "live" })).toBe("replay");
    expect(modeOf({ LLM_MODE: "live", ...gemini, GEMINI_API_KEY: "" })).toBe("replay");
    // The API refuses to record, because it would save people's work as files.
    expect(modeOf({ LLM_MODE: "record", ...gemini })).toBe("replay");
  });

  it.each([
    ["production", { APP_ENV: "prod" }, "not for production"],
    ["production with its own database", { APP_ENV: "prod", DATABASE_URL: APP }, "production"],
    ["one address without the other", { DATABASE_URL: APP }, "DATABASE_OWNER_URL is not set"],
    ["one address without the other", { DATABASE_OWNER_URL: OWNER }, "DATABASE_URL is not set"],
    [
      "a database elsewhere",
      { DATABASE_OWNER_URL: "postgres://a:secret@db.example/x", DATABASE_URL: APP },
      "on this computer",
    ],
    ["a web app elsewhere", { WEB_ORIGIN: "https://groundwork.example" }, "WEB_ORIGIN"],
    ["a port that is none", { API_PORT: "many" }, "API_PORT"],
  ])("refuses %s", (_, env, message) => {
    expect(() => demoSettings(env)).toThrow(message);
    expect(() => demoSettings(env)).not.toThrow("secret");
  });
});
