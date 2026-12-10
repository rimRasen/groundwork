/**
 * AI SDK middleware that records and replays LLM answers (see cassette.ts).
 * - live: passes calls through.
 * - record: returns a saved answer if there is one; otherwise calls the model and saves.
 * - replay: returns the saved answer; never calls the model. A missing cassette is an
 *   error, so a test can't silently reach the network.
 * Streaming is passed through in live mode only (the mentor's streaming comes in M5).
 */
import type { LanguageModelMiddleware } from "ai";
import { type CassetteStore, cassetteKey } from "./cassette.js";

export type LlmMode = "live" | "record" | "replay";

export class CassetteMissingError extends Error {
  override readonly name = "CassetteMissingError";
  constructor(readonly key: string) {
    super(
      `No saved LLM answer for this request (cassette ${key}). ` +
        "Run once with LLM_MODE=record and a working provider to save it.",
    );
  }
}

export function recordReplayMiddleware(
  mode: LlmMode,
  store: CassetteStore,
): LanguageModelMiddleware {
  return {
    async wrapGenerate({ doGenerate, params, model }) {
      if (mode === "live") return doGenerate();

      const key = cassetteKey(params);
      const saved = await store.get(key);
      if (saved) {
        // Tell the client who originally answered (see client.ts answeredBy).
        return {
          ...saved.result,
          providerMetadata: {
            ...saved.result.providerMetadata,
            groundwork: {
              replayedFrom: saved.answeredBy.provider,
              modelId: saved.answeredBy.modelId,
            },
          },
        };
      }
      if (mode === "replay") throw new CassetteMissingError(key);

      const result = await doGenerate();
      await store.put({
        key,
        recordedAt: new Date().toISOString(),
        // The model that actually answered (a provider may resolve an alias to a version).
        answeredBy: {
          provider: model.provider,
          modelId: result.response?.modelId ?? model.modelId,
        },
        prompt: params.prompt,
        result,
      });
      return result;
    },
    async wrapStream({ doStream }) {
      if (mode !== "live") {
        throw new Error("Streaming is not recorded or replayed yet; use LLM_MODE=live.");
      }
      return doStream();
    },
  };
}
