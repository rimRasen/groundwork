import { describe, expect, it } from "vitest";
import { buildProviders, ollamaApiUrl } from "./providers.js";
import { loadAiSettings, loadServerAiSettings } from "./settings.js";

describe("loadAiSettings", () => {
  it("defaults to replay, with Gemini as the only provider", () => {
    const settings = loadAiSettings({});
    expect(settings.LLM_MODE).toBe("replay");
    expect(settings.LLM_PROVIDERS).toEqual(["gemini"]);
  });

  it("treats empty values from .env as unset", () => {
    expect(loadAiSettings({ GEMINI_API_KEY: "" }).GEMINI_API_KEY).toBeUndefined();
  });

  it("rejects an unknown provider", () => {
    expect(() => loadAiSettings({ LLM_PROVIDERS: "gemini,chatgpt" })).toThrow(/LLM_PROVIDERS/);
  });
});

describe("loadServerAiSettings", () => {
  it("refuses to record, which would save juniors' work as files", () => {
    expect(() => loadServerAiSettings({ LLM_MODE: "record" })).toThrow(/juniors' work/);
    expect(loadServerAiSettings({ LLM_MODE: "live" }).LLM_MODE).toBe("live");
  });
});

describe("ollamaApiUrl", () => {
  it("adds /api to the server address once", () => {
    expect(ollamaApiUrl("http://localhost:11434")).toBe("http://localhost:11434/api");
    expect(ollamaApiUrl("http://localhost:11434/")).toBe("http://localhost:11434/api");
    expect(ollamaApiUrl("http://localhost:11434/api")).toBe("http://localhost:11434/api");
  });
});

describe("buildProviders", () => {
  it("skips providers that aren't configured, with a reason, and keeps the order", () => {
    const { providers, skipped } = buildProviders(
      loadAiSettings({ LLM_PROVIDERS: "gemini,ollama", OLLAMA_MODEL: "qwen-test" }),
    );
    expect(providers.map((p) => p.name)).toEqual(["ollama"]);
    expect(providers[0]?.model.modelId).toBe("qwen-test");
    expect(skipped).toEqual([{ name: "gemini", reason: "GEMINI_API_KEY is not set" }]);
  });

  it("builds Gemini when it has a key and a model", () => {
    const { providers } = buildProviders(
      loadAiSettings({
        LLM_PROVIDERS: "gemini",
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-test",
      }),
    );
    expect(providers[0]?.model.modelId).toBe("gemini-test");
  });
});
