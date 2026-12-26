import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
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

describe("a request from another site", () => {
  const send = (method: string, origin?: string) =>
    healthyApp().request("/no-such-route", { method, headers: origin ? { origin } : {} });

  it("can't change anything, also from another port of this computer", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      for (const origin of ["https://evil.example", "http://localhost:3000", "null"]) {
        const res = await send(method, origin);
        expect(res.status, `${method} ${origin}`).toBe(403);
        expect(await res.json()).toEqual({ error: { code: "wrong_origin" } });
      }
    }
  });

  it("is told apart from our own pages, and from programs, which send no origin", async () => {
    expect((await send("POST", "http://localhost:5173")).status).toBe(404);
    expect((await send("POST")).status).toBe(404);
  });

  it("gets no permission to read an answer", async () => {
    const res = await healthyApp().request("/health", {
      headers: { origin: "https://evil.example" },
    });
    expect([...res.headers.keys()].filter((name) => name.startsWith("access-control"))).toEqual([]);
  });
});

describe("every answer", () => {
  it("can't be framed, kept in a cache or read as another type, errors included", async () => {
    for (const path of ["/health", "/no-such-route", "/me"]) {
      const { headers } = await healthyApp().request(path);
      expect(headers.get("x-frame-options"), path).toBe("DENY");
      expect(headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(headers.get("referrer-policy"), path).toBe("no-referrer");
      expect(headers.get("cache-control"), path).toBe("no-store");
    }
  });
});

describe("a very large request", () => {
  const large = "x".repeat(3 * 1024 * 1024 + 1);
  const refused = { error: { code: "request_too_large" } };

  it("is refused by its stated length, before anything else", async () => {
    const headers = { "content-length": String(large.length) };
    const res = await healthyApp().request("/me", { method: "POST", headers, body: large });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(refused);
  });

  it("is refused while it is read when it doesn't state its length", async () => {
    const app = healthyApp();
    app.post("/read", async (c) => c.json(await c.req.json()));
    const body = new Blob([large]).stream();
    const res = await app.request("/read", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(refused);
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

  it("logs a failed query without the values it was sent, but says where it happened", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = healthyApp();
    app.get("/crash", () => {
      const cause = Object.assign(new Error("Key (body)=(Dear Ben)"), { code: "23505" });
      throw new DrizzleQueryError("insert into work_items", ["Dear Ben,\n    at the bank"], cause);
    });
    await app.request("/crash");
    const logged = log.mock.calls.flat().map(String).join("\n");
    log.mockRestore();
    expect(logged).toContain("failed query (23505)");
    expect(logged).toContain("app.test.ts");
    expect(logged).not.toMatch(/Dear Ben|at the bank/);
  });
});
