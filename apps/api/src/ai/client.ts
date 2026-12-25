/**
 * The only way the app calls an LLM (house rule). One call = one structured answer:
 * the caller passes instructions, a prompt and a zod schema, and gets back a validated
 * object plus who answered, tokens and time.
 *
 * Providers are tried in order. The next one is used only when the current one can't
 * answer right now (quota, overload, timeout, not running, not configured). The last one
 * has nobody to hand over to, so it is asked again after a short wait. A model
 * that answers with something invalid is NOT skipped: that's a prompt or schema problem
 * the caller must see.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { APICallError, generateText, LoadAPIKeyError, Output, wrapLanguageModel } from "ai";
import type { z } from "zod";
import {
  type AnsweredBy,
  type CassetteStore,
  FileCassetteStore,
  PendingCassette,
} from "./cassette.js";
import { buildProviders, COMPANIES, type ConfiguredProvider } from "./providers.js";
import { CassetteMissingError, type LlmMode, recordReplayMiddleware } from "./record-replay.js";
import type { AiSettings } from "./settings.js";

export const defaultCassetteDir = fileURLToPath(new URL("../../cassettes", import.meta.url));

export type GenerateRequest<T> = {
  /** What the call is for, e.g. "checker.ai_judged" or "mentor.hint". Logged with each call. */
  purpose: string;
  instructions: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
  /** Stops the call. Then no other provider is asked and nothing is tried again. */
  signal?: AbortSignal | undefined;
};

export type CallRecord = {
  purpose: string;
  answeredBy: AnsweredBy;
  inputTokens: number | undefined;
  outputTokens: number | undefined;
  durationMs: number;
  /** Providers tried before the one that answered, and why each was skipped. */
  fallbacks: { provider: string; reason: string }[];
};

export type GenerateResult<T> = { output: T; call: CallRecord };

export class AiUnavailableError extends Error {
  override readonly name = "AiUnavailableError";
  constructor(readonly attempts: { provider: string; reason: string }[]) {
    super(
      `No LLM provider could answer: ${attempts.map((a) => `${a.provider} (${a.reason})`).join("; ") || "none configured"}`,
    );
  }
}

export type AiClient = {
  generate<T>(request: GenerateRequest<T>): Promise<GenerateResult<T>>;
  /** The other companies that get what is sent, so that people can be told. Left out or empty
   * when nothing leaves our own computers. */
  textGoesTo?: readonly string[];
};

export type AiClientOptions = {
  providers: ConfiguredProvider[];
  /** Providers that were configured in LLM_PROVIDERS but couldn't be built. */
  skipped?: { name: string; reason: string }[];
  mode: LlmMode;
  store: CassetteStore;
  timeoutMs: number;
  /** Waits before asking the last provider again when it is overloaded. None by default. */
  retryDelaysMs?: number[];
  /** Called after every successful call, e.g. to log or store it. */
  onCall?: (call: CallRecord) => void;
};

export function createAiClient(options: AiClientOptions): AiClient {
  // In replay mode no provider is ever called, so a placeholder model is enough when
  // none is configured (e.g. in CI, which has no API keys).
  const candidates =
    options.mode === "replay" && options.providers.length === 0
      ? [replayOnlyProvider]
      : options.providers;

  const companies =
    options.mode === "replay" ? [] : options.providers.flatMap(({ name }) => COMPANIES[name] ?? []);

  return {
    textGoesTo: [...new Set(companies)],
    async generate<T>(request: GenerateRequest<T>): Promise<GenerateResult<T>> {
      const fallbacks = (options.skipped ?? []).map((s) => ({
        provider: s.name,
        reason: s.reason,
      }));

      const last = candidates.at(-1);
      const waits = [...(options.retryDelaysMs ?? [])];
      const queue = [...candidates];
      for (let candidate = queue.shift(); candidate; candidate = queue.shift()) {
        const started = performance.now();
        const pending = new PendingCassette(options.store);
        const middleware = recordReplayMiddleware(options.mode, pending);
        try {
          const result = await generateText({
            model: wrapLanguageModel({ model: candidate.model, middleware }),
            instructions: request.instructions,
            prompt: request.prompt,
            output: Output.object({ schema: request.schema }),
            maxRetries: 0, // retries and fallback are decided below, so they are recorded
            timeout: options.timeoutMs,
            ...(request.signal ? { abortSignal: request.signal } : {}),
            ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
            ...(request.maxOutputTokens === undefined
              ? {}
              : { maxOutputTokens: request.maxOutputTokens }),
          });
          const call: CallRecord = {
            purpose: request.purpose,
            answeredBy: answeredBy(result.providerMetadata, result.response.modelId, candidate),
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            durationMs: Math.round(performance.now() - started),
            fallbacks,
          };
          // Only now is the answer known to fit the schema. Saving earlier would replay an
          // invalid answer on every later run.
          await pending.save();
          options.onCall?.(call);
          return { output: result.output as T, call };
        } catch (error) {
          if (request.signal?.aborted) throw error;
          const reason = fallbackReason(error);
          if (reason === undefined) throw error;
          fallbacks.push({ provider: candidate.name, reason });
          const wait = candidate === last && isBusy(error) ? waits.shift() : undefined;
          if (wait !== undefined) {
            await sleep(wait, undefined, { signal: request.signal });
            queue.push(candidate);
          }
        }
      }
      throw new AiUnavailableError(fallbacks);
    },
  };
}

/** Builds the client from settings: providers in order, cassettes on disk. */
export function createAiClientFromSettings(
  settings: AiSettings,
  onCall?: (call: CallRecord) => void,
): AiClient {
  const { providers, skipped } = buildProviders(settings);
  return createAiClient({
    providers,
    skipped,
    mode: settings.LLM_MODE,
    store: new FileCassetteStore(settings.LLM_CASSETTE_DIR ?? defaultCassetteDir),
    timeoutMs: settings.LLM_TIMEOUT_SECONDS * 1000,
    retryDelaysMs: [1_000, 3_000, 8_000],
    ...(onCall ? { onCall } : {}),
  });
}

/** The provider works but has too much to do right now, so asking again soon can help. */
function isBusy(error: unknown): boolean {
  return (
    APICallError.isInstance(error) &&
    (error.isRetryable || error.statusCode === 429 || (error.statusCode ?? 0) >= 500)
  );
}

/** Why an error means "try the next provider", or undefined if it shouldn't be skipped. */
export function fallbackReason(error: unknown): string | undefined {
  if (error instanceof CassetteMissingError) return undefined;
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    if (status === 429) return "rate limited (429)";
    if (status !== undefined && status >= 500) return `provider error (${status})`;
    if (error.isRetryable) return `temporary failure${status ? ` (${status})` : ""}`;
    return undefined;
  }
  if (LoadAPIKeyError.isInstance(error)) return "missing API key";
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") return "timed out";
    const text = `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}`;
    if (/ECONNREFUSED|ENOTFOUND|fetch failed|ECONNRESET|socket hang up/i.test(text)) {
      return "not reachable";
    }
  }
  return undefined;
}

function answeredBy(
  metadata: Record<string, Record<string, unknown>> | undefined,
  responseModelId: string | undefined,
  candidate: ConfiguredProvider,
): AnsweredBy {
  const replayed = metadata?.groundwork;
  if (typeof replayed?.replayedFrom === "string" && typeof replayed.modelId === "string") {
    return { provider: replayed.replayedFrom, modelId: replayed.modelId, replayed: true };
  }
  return {
    provider: candidate.model.provider,
    modelId: responseModelId ?? candidate.model.modelId,
  };
}

const replayOnlyProvider: ConfiguredProvider = {
  name: "gemini",
  model: {
    specificationVersion: "v4",
    provider: "replay",
    modelId: "replay",
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error("replay-only model: no provider configured")),
    doStream: () => Promise.reject(new Error("replay-only model: no provider configured")),
  },
};
