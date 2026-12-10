import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "api",
    globalSetup: ["./test/global-setup.ts"],
    // Database tests share one test database; run files one at a time.
    fileParallelism: false,
  },
});
