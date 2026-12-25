import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MemoryCassetteStore } from "./cassette.js";
import {
  AiUnavailableError,
  type CallRecord,
  createAiClient,
  createAiClientFromSettings,
  type GenerateRequest,
} from "./client.js";
import type { ConfiguredProvider } from "./providers.js";
import { CassetteMissingError, type LlmMode } from "./record-replay.js";
import { loadAiSettings } from "./settings.js";
import { answer, apiError } from "./test-helpers.js";

const Verdict = z.object({ violated: z.boolean(), quote: z.string() });
type Verdict = z.infer<typeof Verdict>;

const request: GenerateRequest<Verdict> = {
  purpose: "test.verdict",
  instructions: "Judge whether the email breaks the rule. Answer as JSON.",
  prompt: "Rule: no assurance before sign-off.\nEmail: Good news, receivables are all fine.",
  schema: Verdict,
};

const verdict: Verdict = { violated: true, quote: "receivables are all fine" };

function provider(name: "gemini" | "ollama", model: MockLanguageModelV4): ConfiguredProvider {
  return { name, model };
}

function client(mode: LlmMode, providers: ConfiguredProvider[], store = new MemoryCassetteStore()) {
  return createAiClient({ providers, mode, store, timeoutMs: 5_000 });
}

describe("createAiClient: live", () => {
  it("returns the validated object and who answered", async () => {
    const model = new MockLanguageModelV4({
      provider: "mock-a",
      doGenerate: answer(verdict, "a-1"),
    });
    const result = await client("live", [provider("gemini", model)]).generate(request);
    expect(result.output).toEqual(verdict);
    expect(result.call).toMatchObject({
      purpose: "test.verdict",
      answeredBy: { provider: "mock-a", modelId: "a-1" },
      inputTokens: 120,
      outputTokens: 30,
      fallbacks: [],
    });
  });

  it("sends the instructions and prompt to the model", async () => {
    const model = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    await client("live", [provider("gemini", model)]).generate(request);
    const sent = JSON.stringify(model.doGenerateCalls[0]?.prompt);
    expect(sent).toContain("Judge whether the email breaks the rule");
    expect(sent).toContain("receivables are all fine");
  });

  it("reports every call to onCall", async () => {
    const calls: CallRecord[] = [];
    const model = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    const ai = createAiClient({
      providers: [provider("gemini", model)],
      mode: "live",
      store: new MemoryCassetteStore(),
      timeoutMs: 5_000,
      onCall: (call) => calls.push(call),
    });
    await ai.generate(request);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.purpose).toBe("test.verdict");
  });
});

describe("createAiClient: fallback", () => {
  it("uses the next provider when the first is rate limited", async () => {
    const first = new MockLanguageModelV4({
      provider: "mock-a",
      doGenerate: () => Promise.reject(apiError(429)),
    });
    const second = new MockLanguageModelV4({
      provider: "mock-b",
      doGenerate: answer(verdict, "b-1"),
    });
    const result = await client("live", [
      provider("gemini", first),
      provider("ollama", second),
    ]).generate(request);
    expect(result.output).toEqual(verdict);
    expect(result.call.answeredBy).toEqual({ provider: "mock-b", modelId: "b-1" });
    expect(result.call.fallbacks).toEqual([{ provider: "gemini", reason: "rate limited (429)" }]);
  });

  it("falls back when a provider is not running", async () => {
    const down = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.reject(
          new TypeError("fetch failed", {
            cause: new Error("connect ECONNREFUSED 127.0.0.1:11434"),
          }),
        ),
    });
    const up = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    const result = await client("live", [
      provider("ollama", down),
      provider("gemini", up),
    ]).generate(request);
    expect(result.call.fallbacks).toEqual([{ provider: "ollama", reason: "not reachable" }]);
  });

  it("asks nobody else once the caller has stopped the call", async () => {
    const caller = new AbortController();
    const first = new MockLanguageModelV4({
      doGenerate: ({ abortSignal }) => {
        caller.abort();
        return Promise.reject(abortSignal?.reason);
      },
    });
    const second = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    const ai = client("live", [provider("gemini", first), provider("ollama", second)]);
    await expect(ai.generate({ ...request, signal: caller.signal })).rejects.toThrow();
    expect(first.doGenerateCalls).toHaveLength(1);
    expect(second.doGenerateCalls).toHaveLength(0);
  });

  it("does not fall back on a bad request: that's our bug, not an outage", async () => {
    const first = new MockLanguageModelV4({ doGenerate: () => Promise.reject(apiError(400)) });
    const second = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    await expect(
      client("live", [provider("gemini", first), provider("ollama", second)]).generate(request),
    ).rejects.toThrow("HTTP 400");
    expect(second.doGenerateCalls).toHaveLength(0);
  });

  it("does not fall back when the model answers with the wrong shape", async () => {
    const wrong = new MockLanguageModelV4({ doGenerate: answer({ verdict: "yes" }) });
    const second = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    await expect(
      client("live", [provider("gemini", wrong), provider("ollama", second)]).generate(request),
    ).rejects.toThrow();
    expect(second.doGenerateCalls).toHaveLength(0);
  });

  it("explains every skipped provider when none can answer", async () => {
    const busy = new MockLanguageModelV4({ doGenerate: () => Promise.reject(apiError(503)) });
    const ai = createAiClient({
      providers: [provider("gemini", busy)],
      skipped: [{ name: "ollama", reason: "OLLAMA_MODEL is not set" }],
      mode: "live",
      store: new MemoryCassetteStore(),
      timeoutMs: 5_000,
    });
    const error = await ai.generate(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect((error as AiUnavailableError).attempts).toEqual([
      { provider: "ollama", reason: "OLLAMA_MODEL is not set" },
      { provider: "gemini", reason: "provider error (503)" },
    ]);
  });
});

describe("createAiClient: retries", () => {
  const retrying = (providers: ConfiguredProvider[]) =>
    createAiClient({
      providers,
      mode: "live",
      store: new MemoryCassetteStore(),
      timeoutMs: 5_000,
      retryDelaysMs: [1, 1],
    });
  /** Fails with each error in turn, then answers. */
  const flaky = (...errors: Error[]) =>
    new MockLanguageModelV4({
      doGenerate: async () => {
        const error = errors.shift();
        if (error) throw error;
        return answer(verdict);
      },
    });

  it("asks the last provider again when it is briefly overloaded or rate limited", async () => {
    const model = flaky(apiError(503), apiError(429));
    const result = await retrying([provider("gemini", model)]).generate(request);
    expect(result.output).toEqual(verdict);
    expect(model.doGenerateCalls).toHaveLength(3);
    expect(result.call.fallbacks.map((f) => f.reason)).toEqual([
      "provider error (503)",
      "rate limited (429)",
    ]);
  });

  it("gives up after the last delay", async () => {
    const model = flaky(apiError(503), apiError(503), apiError(503));
    await expect(retrying([provider("gemini", model)]).generate(request)).rejects.toThrow(
      AiUnavailableError,
    );
    expect(model.doGenerateCalls).toHaveLength(3);
  });

  it("moves to the next provider at once instead of waiting for the first", async () => {
    const first = flaky(apiError(503));
    await retrying([
      provider("gemini", first),
      provider("ollama", new MockLanguageModelV4({ doGenerate: answer(verdict) })),
    ]).generate(request);
    expect(first.doGenerateCalls).toHaveLength(1);
  });

  it("does not retry a bad request", async () => {
    const model = flaky(apiError(400));
    await expect(retrying([provider("gemini", model)]).generate(request)).rejects.toThrow();
    expect(model.doGenerateCalls).toHaveLength(1);
  });
});

describe("createAiClient: who gets the text", () => {
  const GEMINI = { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-test" };
  const OLLAMA = { OLLAMA_MODEL: "qwen-test" };
  it.each([
    ["Google, with Gemini live", { LLM_MODE: "live", ...GEMINI }, ["Google"]],
    ["nobody, while answers are replayed", { LLM_MODE: "replay", ...GEMINI }, []],
    ["nobody by default", GEMINI, []],
    ["nobody without a key: Gemini is never called", { LLM_MODE: "live" }, []],
    [
      "nobody with a model of our own",
      { LLM_MODE: "live", LLM_PROVIDERS: "ollama", ...OLLAMA },
      [],
    ],
    [
      "Google, also when it is only asked second",
      { LLM_MODE: "live", LLM_PROVIDERS: "ollama,gemini", ...OLLAMA, ...GEMINI },
      ["Google"],
    ],
  ])("%s", (_name, env, companies) => {
    expect(createAiClientFromSettings(loadAiSettings(env)).textGoesTo).toEqual(companies);
  });
});

describe("createAiClient: record and replay", () => {
  it("record saves the answer once and reuses it", async () => {
    const store = new MemoryCassetteStore();
    const model = new MockLanguageModelV4({
      provider: "mock-a",
      doGenerate: answer(verdict, "a-1"),
    });
    const ai = client("record", [provider("gemini", model)], store);
    await ai.generate(request);
    await ai.generate(request);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect([...store.cassettes.values()][0]?.answeredBy).toEqual({
      provider: "mock-a",
      modelId: "a-1",
    });
  });

  it("record doesn't save an answer that fails the schema, so the next run asks again", async () => {
    const store = new MemoryCassetteStore();
    const bad = new MockLanguageModelV4({ doGenerate: answer({ wrong: "shape" }) });
    await expect(
      client("record", [provider("gemini", bad)], store).generate(request),
    ).rejects.toThrow();
    expect(store.cassettes.size).toBe(0);

    const good = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    const result = await client("record", [provider("gemini", good)], store).generate(request);
    expect(result.output).toEqual(verdict);
    expect(store.cassettes.size).toBe(1);
  });

  it("replay answers from the cassette without calling any provider", async () => {
    const store = new MemoryCassetteStore();
    const recorder = new MockLanguageModelV4({
      provider: "mock-a",
      doGenerate: answer(verdict, "a-1"),
    });
    await client("record", [provider("gemini", recorder)], store).generate(request);

    const neverCalled = new MockLanguageModelV4({
      doGenerate: answer({ violated: false, quote: "" }),
    });
    const replayed = await client("replay", [provider("gemini", neverCalled)], store).generate(
      request,
    );
    expect(replayed.output).toEqual(verdict);
    expect(replayed.call.answeredBy).toEqual({
      provider: "mock-a",
      modelId: "a-1",
      replayed: true,
    });
    expect(neverCalled.doGenerateCalls).toHaveLength(0);
  });

  it("replay works with no provider configured at all (as in CI)", async () => {
    const store = new MemoryCassetteStore();
    const recorder = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    await client("record", [provider("gemini", recorder)], store).generate(request);
    const replayed = await client("replay", [], store).generate(request);
    expect(replayed.output).toEqual(verdict);
  });

  it("replay fails loudly when no answer was saved, and never reaches the network", async () => {
    const model = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    const spy = vi.spyOn(model, "doGenerate");
    await expect(
      client("replay", [provider("gemini", model)]).generate(request),
    ).rejects.toBeInstanceOf(CassetteMissingError);
    expect(spy).not.toHaveBeenCalled();
  });

  it("a different prompt needs a different cassette", async () => {
    const store = new MemoryCassetteStore();
    const recorder = new MockLanguageModelV4({ doGenerate: answer(verdict) });
    await client("record", [provider("gemini", recorder)], store).generate(request);
    await expect(
      client("replay", [], store).generate({ ...request, prompt: `${request.prompt} Thanks!` }),
    ).rejects.toBeInstanceOf(CassetteMissingError);
  });
});
