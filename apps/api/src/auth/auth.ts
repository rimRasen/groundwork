/**
 * Signing in (M3.1, T-022). Better Auth handles passwords and sessions; who belongs to
 * which organization, and with which role, comes from our own `members` table.
 *
 * It has its own database connection, marked `app.actor = 'auth'`. Only that connection
 * can read sessions and password hashes.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import { createDatabase, type Database } from "../db/client.js";
import * as schema from "../db/schema.js";

export type Person = {
  user: { id: string; name: string; email: string };
  organization: { id: string; name: string };
  role: schema.Role;
};

export type Auth = {
  /** Answers every request under /auth. */
  handler: (request: Request) => Promise<Response>;
  /** The signed-in person, or undefined without a valid session. */
  whoIs: (headers: Headers) => Promise<Person | undefined>;
};

export const createAuthDatabase = (url: string) =>
  createDatabase(url, { maxConnections: 4, settings: { "app.actor": "auth" } });

export type AuthOptions = {
  db: Database;
  secret: string;
  webOrigin: string;
  /** Three tries to sign in per 10 seconds and address. Off for local use and tests, where
   * everybody has the same address. */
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
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    advanced: { database: { generateId: "uuid" } },
    // Admins create people; nobody signs themselves up.
    emailAndPassword: { enabled: true, disableSignUp: true },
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
        .select({ role: schema.members.role, organization: schema.organizations })
        .from(schema.members)
        .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
        .where(eq(schema.members.userId, id))
        .limit(1);
      if (!member) return undefined;
      return {
        user: { id, name, email },
        organization: { id: member.organization.id, name: member.organization.name },
        role: member.role,
      };
    },
  };
}
