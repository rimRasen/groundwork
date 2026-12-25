/**
 * Signing in (M3.1, T-022). Better Auth handles passwords and sessions; who belongs to
 * which organization, and with which role, comes from our own `members` table.
 *
 * It has its own database connection, marked `app.actor = 'auth'`. Only that connection
 * can read sessions and password hashes.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq } from "drizzle-orm";
import { createDatabase, type Database } from "../db/client.js";
import * as schema from "../db/schema.js";
import { AppError } from "../errors.js";

export type Person = {
  user: { id: string; name: string; email: string };
  organization: { id: string; name: string };
  role: schema.Role;
};

export type SignedInPerson = Person & {
  /** Their password is one an admin set (D-031). Until they choose their own, `signedIn`
   * refuses them everything. */
  mustChoosePassword: boolean;
};

/** The same for a first password and for one's own. */
export const PASSWORD_LENGTH = { min: 12, max: 128 };

export type Auth = {
  /** Answers every request under /auth. */
  handler: (request: Request) => Promise<Response>;
  /** The signed-in person, or undefined without a valid session. */
  whoIs: (headers: Headers) => Promise<SignedInPerson | undefined>;
  /** Changes the caller's password and ends all their sessions. Answers with the cookies of
   * a new session, which replaces the caller's. */
  changePassword: (
    headers: Headers,
    passwords: { currentPassword: string; newPassword: string },
  ) => Promise<string[]>;
};

export const createAuthDatabase = (url: string) =>
  createDatabase(url, { maxConnections: 4, settings: { "app.actor": "auth" } });

export type AuthOptions = {
  db: Database;
  secret: string;
  webOrigin: string;
  /** Three tries to sign in per 10 seconds and address, and as many to change a password. Off
   * for local use and tests, where everybody has the same address. */
  limitTries?: boolean;
};

export function createAuth({ db, secret, webOrigin, limitTries = false }: AuthOptions): Auth {
  const auth = betterAuth({
    secret,
    baseURL: webOrigin,
    basePath: "/auth",
    trustedOrigins: [webOrigin],
    database: drizzleAdapter(db, {
      provider: "pg",
      // Changing a password ends sessions, writes and starts one: all of it or nothing.
      transaction: true,
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    advanced: { database: { generateId: "uuid" } },
    // Admins create people; nobody signs themselves up.
    emailAndPassword: {
      ...{ enabled: true, disableSignUp: true },
      ...{ minPasswordLength: PASSWORD_LENGTH.min, maxPasswordLength: PASSWORD_LENGTH.max },
    },
    account: {
      additionalFields: { ownPasswordAt: { type: "date", required: false, input: false } },
    },
    databaseHooks: {
      account: {
        update: {
          // Here only the person changes it, so the same UPDATE says that it is their own.
          before: async (account) =>
            account.password ? { data: { ...account, ownPasswordAt: new Date() } } : undefined,
        },
      },
    },
    // Unexpected errors go to the API's own handler. The library would log a failed query
    // with its values, password hashes among them.
    onAPIError: { throw: true },
    // The library decides by NODE_ENV, which nothing here sets.
    rateLimit: { enabled: limitTries },
    telemetry: { enabled: false },
  });

  return {
    handler: (request) => auth.handler(request),
    async whoIs(headers) {
      const session = await auth.api.getSession({ headers });
      if (!session) return undefined;
      const { id, name, email } = session.user;
      // One organization per person in the MVP.
      const [member] = await db
        .select({
          role: schema.members.role,
          organization: schema.organizations,
          ownPasswordAt: schema.accounts.ownPasswordAt,
        })
        .from(schema.members)
        .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
        .leftJoin(
          schema.accounts,
          and(eq(schema.accounts.userId, id), eq(schema.accounts.providerId, "credential")),
        )
        .where(eq(schema.members.userId, id))
        .limit(1);
      if (!member) return undefined;
      return {
        user: { id, name, email },
        organization: { id: member.organization.id, name: member.organization.name },
        role: member.role,
        mustChoosePassword: !member.ownPasswordAt,
      };
    },
    async changePassword(from, passwords) {
      // Through the handler like a request from outside: `auth.api` doesn't limit the tries.
      const headers = new Headers(from);
      headers.delete("content-length");
      headers.set("content-type", "application/json");
      const res = await auth.handler(
        new Request(new URL("/auth/change-password", webOrigin), {
          ...{ method: "POST", headers },
          body: JSON.stringify({ ...passwords, revokeOtherSessions: true }),
        }),
      );
      if (res.ok) return res.headers.getSetCookie();
      if (res.status === 429) throw new AppError("too_many_tries", 429);
      if (res.status === 401) throw new AppError("not_signed_in", 401);
      const { code } = ((await res.json().catch(() => null)) ?? {}) as { code?: string };
      if (code === "INVALID_PASSWORD") throw new AppError("wrong_password", 422);
      throw new Error(`changing a password failed: ${res.status} ${code ?? "no code"}`);
    },
  };
}
