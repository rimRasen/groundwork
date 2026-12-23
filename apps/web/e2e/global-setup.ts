import { execSync } from "node:child_process";

/** The tests sign in as the demo people. Creating them again changes nothing. */
export default function globalSetup() {
  execSync("pnpm seed people", { cwd: "../..", stdio: "inherit" });
}
