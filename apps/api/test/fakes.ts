/** Stand-ins for tests that don't touch the database, sign-in or a model. */
import type { AiClient } from "../src/ai/client.js";
import type { AppDeps } from "../src/app.js";
import type { Verdict } from "../src/checker/judge.js";

export const followed: Verdict = {
  reasoning: "The work follows the rule.",
  applies: true,
  violated: false,
  quote: "",
  confidence: "high",
};

/** Rejects when the signal does, like a real call. */
function aborted(signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    if (signal?.aborted) reject(signal.reason);
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

/** A model whose verdict is decided by the test, from the prompt it was sent. */
export function fakeJudge(
  answer: (prompt: string) => Partial<Verdict> | Promise<Partial<Verdict>> = () => ({}),
) {
  const requests: { instructions: string; prompt: string }[] = [];
  const ai: AiClient = {
    async generate({ purpose, instructions, prompt, schema, signal }) {
      requests.push({ instructions, prompt });
      const verdict = await Promise.race([answer(prompt), aborted(signal)]);
      return {
        output: schema.parse({ ...followed, ...verdict }),
        call: {
          purpose,
          answeredBy: { provider: "fake", modelId: "fake" },
          inputTokens: undefined,
          outputTokens: undefined,
          durationMs: 0,
          fallbacks: [],
        },
      };
    },
  };
  return { ai, requests };
}

export const withoutDatabase: Pick<AppDeps, "db" | "auth" | "ai" | "webOrigin"> = {
  db: undefined as never,
  auth: {
    handler: async () => new Response(null, { status: 404 }),
    whoIs: async () => undefined,
    changePassword: async () => [],
  },
  ai: fakeJudge().ai,
  webOrigin: "http://localhost:5173",
};
