/** What route files share: who may call an endpoint, and checking what they send. */
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import type { z } from "zod";
import type { Auth, SignedInPerson } from "./auth/auth.js";
import type { Role } from "./db/schema.js";
import { AppError } from "./errors.js";

export type SignedIn = { Variables: { person: SignedInPerson } };

async function whoAsks(auth: Auth, headers: Headers): Promise<SignedInPerson> {
  const person = await auth.whoIs(headers);
  if (!person) throw new AppError("not_signed_in", 401);
  return person;
}

/** For the few routes that also answer somebody who has yet to choose a password (D-031). */
export function signedInAtAll(auth: Auth): MiddlewareHandler<SignedIn> {
  return async (c, next) => {
    c.set("person", await whoAsks(auth, c.req.raw.headers));
    await next();
  };
}

/**
 * Lets only signed-in people through who chose their own password, and only these roles when
 * any are named.
 */
export function signedIn(auth: Auth, ...roles: Role[]): MiddlewareHandler<SignedIn> {
  return async (c, next) => {
    const person = await whoAsks(auth, c.req.raw.headers);
    // Whoever set the password knows it, so this may not be the person at all.
    if (person.mustChoosePassword) throw new AppError("password_change_required", 403);
    if (roles.length > 0 && !roles.includes(person.role)) throw new AppError("forbidden", 403);
    c.set("person", person);
    await next();
  };
}

const READS = ["GET", "HEAD", "OPTIONS"];

/**
 * Refuses a change that a page of another site asks for with the person's cookie (M10.2).
 * Browsers name the page's origin with every such request, and a page can't change that.
 * Another port of this computer is another origin, although the cookie is sent from there.
 */
export function fromOurPages(webOrigin: string): MiddlewareHandler {
  const ours = new URL(webOrigin).origin;
  return async (c, next) => {
    const origin = c.req.header("origin");
    if (!READS.includes(c.req.method) && origin !== undefined && origin !== ours) {
      throw new AppError("wrong_origin", 403);
    }
    await next();
  };
}

/** Answers hold people's work: no cache keeps them, no page frames them (M10.2). */
export const answerHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
};

/** The names of the wrong fields go back with the error code. */
function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
  throw new AppError("invalid_input", 422, undefined, { fields });
}

/** Checks a JSON body. */
export const body = <T>(schema: z.ZodType<T>) => validator("json", (value) => check(schema, value));

/** Checks what follows the question mark in the address. */
export const query = <T>(schema: z.ZodType<T>) =>
  validator("query", (value) => check(schema, value));

/** Checks a form with a file. */
export const form = <T>(schema: z.ZodType<T>) => validator("form", (value) => check(schema, value));

/** Refuses a large request before it is read into memory. */
export const maxSize = (bytes: number) =>
  bodyLimit({
    maxSize: bytes,
    onError: (c) => {
      const isUpload = c.req.header("content-type")?.startsWith("multipart/form-data");
      throw new AppError(isUpload ? "file_too_large" : "request_too_large", 413);
    },
  });
