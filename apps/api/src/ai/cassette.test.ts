import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LanguageModelV4CallOptions } from "@ai-sdk/provider";
import { afterEach, describe, expect, it } from "vitest";
import { cassetteKey, FileCassetteStore, stableJson } from "./cassette.js";
import { answer } from "./test-helpers.js";

const params: LanguageModelV4CallOptions = {
  prompt: [{ role: "user", content: [{ type: "text", text: "Is this email compliant?" }] }],
  temperature: 0,
};

describe("cassetteKey", () => {
  it("is the same for the same request", () => {
    expect(cassetteKey(params)).toBe(cassetteKey(structuredClone(params)));
  });

  it("changes when the prompt changes", () => {
    const other: LanguageModelV4CallOptions = {
      ...params,
      prompt: [{ role: "user", content: [{ type: "text", text: "Is this workpaper compliant?" }] }],
    };
    expect(cassetteKey(other)).not.toBe(cassetteKey(params));
  });

  it("ignores abort signals and headers", () => {
    const withExtras: LanguageModelV4CallOptions = {
      ...params,
      abortSignal: new AbortController().signal,
      headers: { "x-request-id": "123" },
    };
    expect(cassetteKey(withExtras)).toBe(cassetteKey(params));
  });
});

describe("stableJson", () => {
  it("doesn't depend on key order", () => {
    expect(stableJson({ b: 1, a: { d: 2, c: 3 } })).toBe(stableJson({ a: { c: 3, d: 2 }, b: 1 }));
  });
});

describe("FileCassetteStore", () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("saves and loads a cassette, keeping dates as dates", async () => {
    dir = await mkdtemp(join(tmpdir(), "groundwork-cassettes-"));
    const store = new FileCassetteStore(dir);
    await store.put({
      key: "abc",
      recordedAt: "2026-12-10T12:00:00.000Z",
      answeredBy: { provider: "google", modelId: "gemini-test" },
      prompt: params.prompt,
      result: answer({ ok: true }),
    });
    const loaded = await store.get("abc");
    expect(loaded?.answeredBy.modelId).toBe("gemini-test");
    expect(loaded?.result.response?.timestamp).toBeInstanceOf(Date);
  });

  it("returns undefined for a missing cassette", async () => {
    dir = await mkdtemp(join(tmpdir(), "groundwork-cassettes-"));
    expect(await new FileCassetteStore(dir).get("missing")).toBeUndefined();
  });
});
