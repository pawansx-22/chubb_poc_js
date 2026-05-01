import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { executeSuite } from "../src/core/executor.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

async function main(): Promise<void> {
  const resultsDir = path.join(ROOT, "tmp_allure_results");
  if (fs.existsSync(resultsDir)) fs.rmSync(resultsDir, { recursive: true, force: true });

  const suiteMetadata = {
    suite: "energy_suite",
    executionMode: "full",
    parallel: true,
    max_workers: 2,
    allure: { enabled: true, results_dir: resultsDir },
    config: {
      region: "NA",
      lob: "RC",
      goldDataPath: "x",
      documentId: "x",
      configFile: "x",
      prodCode: "x",
      country: "x",
      lobCode: "x",
      compareFields: ["x"],
    },
    tests: [
      {
        name: "test-1",
        steps: [
          { action: "getSubmissionId", input: { submissionId: "SUB-1" }, output: "submissionId" },
          { action: "validateKafka", stage: "100", input: { stage: "100", timeoutMs: 300000 }, output: "kafkaMsg_100" },
        ],
      },
      {
        name: "test-2",
        steps: [
          { action: "getSubmissionId", input: { submissionId: "SUB-2" }, output: "submissionId" },
          { action: "validateKafka", stage: "500", input: { stage: "500", timeoutMs: 300000 }, output: "kafkaMsg_500" },
        ],
      },
    ],
  };

  mockHooks.waitForEvent = async () => true;
  const summary = await executeSuite(suiteMetadata);
  resetHooks();

  assert.equal(summary.total, 2);
  assert.equal(summary.failed, 0);
  assert.equal(summary.passed, 2);
  assert.ok(fs.existsSync(path.join(resultsDir, "test-1")));
  assert.ok(fs.existsSync(path.join(resultsDir, "test-2")));
  console.log("SUITE TESTS OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
