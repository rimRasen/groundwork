import { defineConfig } from "vitest/config";

// One Vitest run for the whole repo; each package is its own project.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
    passWithNoTests: true,
  },
});
