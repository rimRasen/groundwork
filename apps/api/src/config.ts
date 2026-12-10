/**
 * Settings from environment variables, validated once at startup. The API refuses to
 * start with a missing or invalid value instead of failing later.
 */
import { z } from "zod";

const EnvSchema = z.object({
  APP_ENV: z.enum(["dev", "test", "prod"]).default("dev"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  /** The restricted app role's connection string (never the owner, T-002). */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type Config = z.infer<typeof EnvSchema>;

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new ConfigError(`Invalid configuration: ${problems}`);
  }
  return result.data;
}
