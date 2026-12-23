/**
 * Saved LLM answers ("cassettes"). A cassette is keyed by a hash of what was asked
 * (prompt, output format, generation settings), not by who answered, so a replay
 * returns the same answer whichever provider is configured.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from "@ai-sdk/provider";

export type AnsweredBy = { provider: string; modelId: string; replayed?: boolean };

export type Cassette = {
  key: string;
  recordedAt: string;
  answeredBy: AnsweredBy;
  /** The prompt as sent, kept so cassette files can be read and reviewed by people. */
  prompt: unknown;
  result: LanguageModelV4GenerateResult;
};

export interface CassetteStore {
  get(key: string): Promise<Cassette | undefined>;
  put(cassette: Cassette): Promise<void>;
}

/** The parts of a call that decide its answer. Signals, headers and IDs are left out. */
export function cassetteKey(params: LanguageModelV4CallOptions): string {
  const relevant = {
    prompt: params.prompt,
    responseFormat: params.responseFormat,
    maxOutputTokens: params.maxOutputTokens,
    temperature: params.temperature,
    topP: params.topP,
    topK: params.topK,
    stopSequences: params.stopSequences,
    seed: params.seed,
    tools: params.tools,
    toolChoice: params.toolChoice,
  };
  return createHash("sha256").update(stableJson(relevant)).digest("hex").slice(0, 32);
}

/** JSON with object keys sorted, so equal values always give equal text. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, child: unknown) => {
    if (child && typeof child === "object" && !Array.isArray(child)) {
      return Object.fromEntries(
        Object.entries(child as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
      );
    }
    return child;
  });
}

export class FileCassetteStore implements CassetteStore {
  constructor(private readonly dir: string) {}

  async get(key: string): Promise<Cassette | undefined> {
    try {
      const text = await readFile(join(this.dir, `${key}.json`), "utf8");
      return reviveDates(JSON.parse(text) as Cassette);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  async put(cassette: Cassette): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const path = join(this.dir, `${cassette.key}.json`);
    await writeFile(path, `${JSON.stringify(cassette, null, 2)}\n`, "utf8");
  }
}

export class MemoryCassetteStore implements CassetteStore {
  readonly cassettes = new Map<string, Cassette>();

  async get(key: string): Promise<Cassette | undefined> {
    return this.cassettes.get(key);
  }

  async put(cassette: Cassette): Promise<void> {
    this.cassettes.set(cassette.key, cassette);
  }
}

/** Holds a new cassette until the caller has validated the answer, then saves it. */
export class PendingCassette implements CassetteStore {
  private cassette: Cassette | undefined;

  constructor(private readonly store: CassetteStore) {}

  get(key: string): Promise<Cassette | undefined> {
    return this.store.get(key);
  }

  async put(cassette: Cassette): Promise<void> {
    this.cassette = cassette;
  }

  async save(): Promise<void> {
    if (this.cassette) await this.store.put(this.cassette);
  }
}

function reviveDates(cassette: Cassette): Cassette {
  const timestamp = cassette.result.response?.timestamp;
  if (cassette.result.response && typeof timestamp === "string") {
    cassette.result.response.timestamp = new Date(timestamp);
  }
  return cassette;
}
