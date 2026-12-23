/** Stand-ins for tests that don't touch the database or sign-in. */
import type { AppDeps } from "../src/app.js";

export const withoutDatabase: Pick<AppDeps, "db" | "auth"> = {
  db: undefined as never,
  auth: { handler: async () => new Response(null, { status: 404 }), whoIs: async () => undefined },
};
