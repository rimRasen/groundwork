import { describe, expect, it } from "vitest";
import { withoutDatabase } from "../test/fakes.js";
import { createApp } from "./app.js";
import { AppError } from "./errors.js";

const healthyApp = () => createApp({ ...withoutDatabase, checkDatabase: async () => true });

describe("GET /health", () => {
  it("returns ok when the database answers", async () => {
    const res = await healthyApp().request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("returns 503 when the database doesn't answer", async () => {
    const res = await createApp({ ...withoutDatabase, checkDatabase: async () => false }).request(
      "/health",
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", database: "unreachable" });
  });
});

describe("error handling", () => {
  it("answers unknown routes with a not_found code", async () => {
    const res = await healthyApp().request("/no-such-route");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found" } });
  });

  it("maps domain errors to their status and code", async () => {
    const app = healthyApp();
    app.get("/boom", () => {
      throw new AppError("rule_not_found", 404);
    });
    const res = await app.request("/boom");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "rule_not_found" } });
  });

  it("hides unexpected errors behind internal_error", async () => {
    const app = healthyApp();
    app.get("/crash", () => {
      throw new Error("database password is hunter2");
    });
    const res = await app.request("/crash");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "internal_error" } });
  });
});
