import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { executeSuite } from "../src/core/executor.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

afterEach(() => resetHooks());

describe("suite execution", () => {
  it("parallel suite with allure artifacts", async () => {
    mockHooks.waitForEvent = async () => true;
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

    const summary = await executeSuite(suiteMetadata);
    expect(summary.total).toBe(2);
    expect(summary.failed).toBe(0);
    expect(summary.passed).toBe(2);
    expect(fs.existsSync(path.join(resultsDir, "test-1"))).toBe(true);
    expect(fs.existsSync(path.join(resultsDir, "test-2"))).toBe(true);
  });
});
