/**
 * LLM settings (D-004). Read separately from the API's core config so scripts and
 * evaluations can use the AI client without a database.
 */
import { z } from "zod";

const ProviderName = z.enum(["gemini", "ollama"]);
export type ProviderName = z.infer<typeof ProviderName>;

const SettingsSchema = z.object({
  /** Providers asked in this order; the next is used only when one can't answer. Gemini
   * alone by default (D-004); a local Ollama model only when it is named here. */
  LLM_PROVIDERS: z
    .string()
    .default("gemini")
    .transform((value) =>
      value
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean),
    )
    .pipe(z.array(ProviderName).min(1)),
  /** live: call providers · record: reuse saved answers, call and save missing ones ·
   * replay: saved answers only, never the network (tests always use replay). */
  LLM_MODE: z.enum(["live", "record", "replay"]).default("replay"),
  LLM_CASSETTE_DIR: z.string().optional(),
  LLM_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(120),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  /** The Ollama server, e.g. http://localhost:11434 (the client adds /api). */
  OLLAMA_URL: z.url().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().optional(),
});

export type AiSettings = z.infer<typeof SettingsSchema>;

/** For the API server. Recording saves every prompt, and so juniors' work, in the repo. */
export function loadServerAiSettings(env?: Record<string, string | undefined>): AiSettings {
  const settings = loadAiSettings(env);
  if (settings.LLM_MODE === "record") {
    throw new Error("The API can't run with LLM_MODE=record: it would save juniors' work as files");
  }
  return settings;
}

export function loadAiSettings(env: Record<string, string | undefined> = process.env): AiSettings {
  // Treat empty strings from .env ("GEMINI_API_KEY=") as unset.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = SettingsSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid LLM configuration: ${problems}`);
  }
  return result.data;
}
