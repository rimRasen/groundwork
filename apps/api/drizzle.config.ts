// drizzle-kit settings: `pnpm --filter @groundwork/api db:generate` writes migrations here.
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  casing: "snake_case",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.DATABASE_OWNER_URL ??
      "postgres://groundwork:groundwork@localhost:5433/groundwork",
  },
});
