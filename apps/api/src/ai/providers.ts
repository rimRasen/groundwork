/**
 * Builds the provider list from settings, in order. A provider that isn't configured
 * (no API key, no model name) is skipped with a reason instead of failing at call time.
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { createOllama } from "ollama-ai-provider-v2";
import type { AiSettings, ProviderName } from "./settings.js";

export type ConfiguredProvider = { name: ProviderName; model: Exclude<LanguageModel, string> };
/** Who runs each provider, as people know them. Null: whoever runs Groundwork does. */
export const COMPANIES: Record<ProviderName, string | null> = { gemini: "Google", ollama: null };
export type SkippedProvider = { name: ProviderName; reason: string };

/** The provider wants the API path; people configure the server address. */
export function ollamaApiUrl(serverUrl: string): string {
  const root = serverUrl.replace(/\/+$/, "");
  return root.endsWith("/api") ? root : `${root}/api`;
}

export function buildProviders(settings: AiSettings): {
  providers: ConfiguredProvider[];
  skipped: SkippedProvider[];
} {
  const providers: ConfiguredProvider[] = [];
  const skipped: SkippedProvider[] = [];

  for (const name of settings.LLM_PROVIDERS) {
    if (name === "gemini") {
      if (!settings.GEMINI_API_KEY) skipped.push({ name, reason: "GEMINI_API_KEY is not set" });
      else if (!settings.GEMINI_MODEL) skipped.push({ name, reason: "GEMINI_MODEL is not set" });
      else {
        const google = createGoogleGenerativeAI({ apiKey: settings.GEMINI_API_KEY });
        providers.push({ name, model: google(settings.GEMINI_MODEL) });
      }
    } else if (name === "ollama") {
      if (!settings.OLLAMA_MODEL) skipped.push({ name, reason: "OLLAMA_MODEL is not set" });
      else {
        const ollama = createOllama({ baseURL: ollamaApiUrl(settings.OLLAMA_URL) });
        providers.push({ name, model: ollama(settings.OLLAMA_MODEL) });
      }
    }
  }
  return { providers, skipped };
}
