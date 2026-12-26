/**
 * Settings from environment variables, validated once at startup. The API refuses to
 * start with a missing or invalid value instead of failing later.
 */
import { z } from "zod";

/** Signs session cookies in dev and test. Production must set its own AUTH_SECRET. */
const DEVELOPMENT_SECRET = "development-only-secret-not-for-production";

const EnvSchema = z
  .object({
    APP_ENV: z.enum(["dev", "test", "prod"]).default("dev"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(8000),
    /** The restricted app role's connection string (never the owner, T-002). */
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Where the web app is served; sign-in requests from other origins are refused. */
    WEB_ORIGIN: z.url().default("http://localhost:5173"),
    AUTH_SECRET: z.string().min(32).default(DEVELOPMENT_SECRET),
  })
  .refine((env) => env.APP_ENV !== "prod" || env.AUTH_SECRET !== DEVELOPMENT_SECRET, {
    path: ["AUTH_SECRET"],
    message: "must be set in production",
  });

export type Config = z.infer<typeof EnvSchema>;

/** Only this computer reaches a local API: its demo passwords are public. In production
 * every address, for the proxy in front of it. */
export const listensOn = ({ APP_ENV }: Config): { hostname?: string } =>
  APP_ENV === "prod" ? {} : { hostname: "localhost" };

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // A blank line in .env (`AUTH_SECRET=`) means "not set", not an empty value.
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = EnvSchema.safeParse(set);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new ConfigError(`Invalid configuration: ${problems}`);
  }
  return result.data;
}
