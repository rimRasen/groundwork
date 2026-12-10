/** Builders for fake model answers, shared by the AI tests. */
import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { APICallError } from "ai";

export function answer(value: unknown, modelId = "mock-model-1"): LanguageModelV4GenerateResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    finishReason: { unified: "stop", raw: "stop" },
    usage: {
      inputTokens: { total: 120, noCache: 120, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 30, text: 30, reasoning: 0 },
    },
    warnings: [],
    response: { id: "response-1", modelId, timestamp: new Date("2026-12-10T12:00:00Z") },
  };
}

export function apiError(
  statusCode: number,
  isRetryable = statusCode === 429 || statusCode >= 500,
) {
  return new APICallError({
    message: `HTTP ${statusCode}`,
    url: "https://provider.test/v1/generate",
    requestBodyValues: {},
    statusCode,
    isRetryable,
  });
}
