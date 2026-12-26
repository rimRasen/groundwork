/** The demo password is in this public repository, so its people must not get into production. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { testDatabaseOwnerUrl, testDatabaseUrl } from "./env.js";

const api = fileURLToPath(new URL("..", import.meta.url));

it.each(["people", "firm", "second-firm", "history"])(
  "pnpm seed %s refuses production",
  (what) => {
    const { status, stderr } = spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/seed.ts", what],
      {
        cwd: api,
        encoding: "utf8",
        env: {
          ...process.env,
          ...{ APP_ENV: "prod", DATABASE_OWNER_URL: testDatabaseOwnerUrl },
          DATABASE_URL: testDatabaseUrl,
        },
      },
    );
    expect(stderr).toContain("The demo people are not for production.");
    expect(status).toBe(1);
  },
  20_000,
);
