/** What route files share: who may call an endpoint, and checking what they send. */
import type { MiddlewareHandler } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import type { Auth, Person } from "./auth/auth.js";
import type { Role } from "./db/schema.js";
import { AppError } from "./errors.js";

export type SignedIn = { Variables: { person: Person } };

/** Lets only signed-in people through, and only these roles when any are named. */
export function signedIn(auth: Auth, ...roles: Role[]): MiddlewareHandler<SignedIn> {
  return async (c, next) => {
    const person = await auth.whoIs(c.req.raw.headers);
    if (!person) throw new AppError("not_signed_in", 401);
    if (roles.length > 0 && !roles.includes(person.role)) throw new AppError("forbidden", 403);
    c.set("person", person);
    await next();
  };
}

/** Checks a JSON body. The names of the wrong fields go back with the error code. */
export const body = <T>(schema: z.ZodType<T>) =>
  validator("json", (value) => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new AppError("invalid_input", 422, undefined, fields);
  });
