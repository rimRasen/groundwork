import { execSync } from "node:child_process";

/** The tests use the demo people and engagements. Creating them again changes nothing. */
export default function globalSetup() {
  for (const part of ["people", "register"]) {
    execSync(`pnpm seed ${part}`, { cwd: "../..", stdio: "inherit" });
  }
}
