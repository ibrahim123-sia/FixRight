// Builds every contractor's published network files with the agentify-website build
// script from the Cognizant repo (set AGENTIC_WEB_DIR to its clone, default ../agentic-web).
// Usage: node scripts/build-all.mjs [--regen] [--check]
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.resolve(process.env.AGENTIC_WEB_DIR || path.join(ROOT, "..", "agentic-web"));
const BUILD = path.join(WEB, "skills", "agentify-website", "scripts", "build_network.mjs");
const SITES = {plumber: "copper_pipe_plumbing", hvac: "coolbreeze_hvac", electrician: "brightspark_electric", plumber2: "riverbend_plumbing", hvac2: "northwind_climate", fixright: "fixright_concierge"};
let failed = false;
for (const [site, network] of Object.entries(SITES)) {
  if (process.argv.includes("--regen") && site !== "plumber") {
    spawnSync("node", [path.join(ROOT, "scripts", "gen-contractor.mjs"), site], {stdio: "inherit"});
  }
  const dir = path.join(ROOT, "sites", site);
  const args = [BUILD, path.join(dir, `${network}.hocon`), "--manifest", path.join(dir, "agent-manifest.json")];
  if (process.argv.includes("--check")) {
    args.push("--check");
  }
  const result = spawnSync("node", args, {encoding: "utf8"});
  const lines = (result.stdout + result.stderr).split("\n").filter((l) => /ERROR|WARN|FAILED|^OK/.test(l));
  console.log(`${site}: ${result.status === 0 ? "ok" : "FAILED"}`, lines.join("\n"));
  failed ||= result.status !== 0;
}
process.exit(failed ? 1 : 0);
