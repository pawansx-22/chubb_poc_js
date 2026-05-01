import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as executor from "../src/core/executor.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

const config = () => ({
  region: "NA",
  lob: "RC",
  goldDataPath: "x",
  documentId: "x",
  configFile: "x",
  prodCode: "x",
  country: "x",
  lobCode: "x",
  compareFields: ["x"],
});

async function main(): Promise<void> {
  const resultsDir = path.join(ROOT, "tmp_allure_workers");
  if (fs.existsSync(resultsDir)) fs.rmSync(resultsDir, { recursive: true, force: true });

  const suite = {
    suite: "workers",
    parallel: true,
    max_workers: 2,
    allure: { enabled: true, results_dir: resultsDir },
    config: config(),
    tests: [
      { name: "t1", steps: [{ action: "getSubmissionId", input: { submissionId: "1" }, output: "submissionId" }] },
      { name: "t2", steps: [{ action: "getSubmissionId", input: { submissionId: "2" }, output: "submissionId" }] },
      { name: "t3", steps: [{ action: "getSubmissionId", input: { submissionId: "3" }, output: "submissionId" }] },
    ],
  };

  const state = { running: 0, max_seen: 0 };
  executor.hooks.executeWorkflowForSteps = async () => {
    state.running += 1;
    state.max_seen = Math.max(state.max_seen, state.running);
    await new Promise((r) => setTimeout(r, 50));
    state.running -= 1;
  };

  const summary = await executor.executeSuite(suite);
  executor.resetHooks();

  assert.equal(summary.failed, 0);
  assert.equal(summary.total, 3);
  assert.ok(state.max_seen <= 2, `max_seen=${state.max_seen} > 2`);
  assert.ok(fs.existsSync(path.join(resultsDir, "t1")));
  console.log("PARALLEL WORKERS TEST OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
