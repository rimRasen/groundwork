import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { AppError } from "./errors.js";

describe("GET /health", () => {
  it("returns ok", async () => {
    const res = await createApp().request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("error handling", () => {
  it("answers unknown routes with a not_found code", async () => {
    const res = await createApp().request("/no-such-route");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found" } });
  });

  it("maps domain errors to their status and code", async () => {
    const app = createApp();
    app.get("/boom", () => {
      throw new AppError("rule_not_found", 404);
    });
    const res = await app.request("/boom");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "rule_not_found" } });
  });

  it("hides unexpected errors behind internal_error", async () => {
    const app = createApp();
    app.get("/crash", () => {
      throw new Error("database password is hunter2");
    });
    const res = await app.request("/crash");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "internal_error" } });
  });
});
