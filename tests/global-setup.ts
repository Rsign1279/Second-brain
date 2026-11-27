import { execFileSync } from "node:child_process";
export default function setup() {
  execFileSync("node", ["scripts/db-reset.mjs", "sb_test"], { stdio: "inherit" });
}
