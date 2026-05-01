import * as assert from "node:assert/strict";
import { executeSuite } from "../src/core/executor.js";
import { validateMetadata } from "../src/core/metadataReader.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

const baseConfig = () => ({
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

async function testFailFastFalseContinues(): Promise<void> {
  const suite = {
    suite: "s1",
    executionMode: "full",
    config: baseConfig(),
    tests: [
      { name: "bad-first", steps: [{ action: "sendEmail", input: {} }] },
      {
        name: "good-second",
        steps: [
          { action: "getSubmissionId", input: { submissionId: "SUB-OK" }, output: "submissionId" },
          { action: "validateKafka", stage: "100", input: { stage: "100", timeoutMs: 300000 }, output: "kafkaMsg_100" },
        ],
      },
    ],
  };
  mockHooks.waitForEvent = async () => true;
  const summary = await executeSuite(suite, { fail_fast: false });
  resetHooks();
  assert.equal(summary.total, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.passed, 1);
  assert.equal(summary.failures.length, 1);
}

async function testFailFastTrueStops(): Promise<void> {
  const suite = {
    suite: "s2",
    executionMode: "full",
    config: baseConfig(),
    tests: [
      { name: "bad-first", steps: [{ action: "sendEmail", input: {} }] },
      {
        name: "would-have-passed",
        steps: [
          { action: "getSubmissionId", input: { submissionId: "SUB-OK" }, output: "submissionId" },
          { action: "validateKafka", stage: "100", input: { stage: "100", timeoutMs: 300000 }, output: "kafkaMsg_100" },
        ],
      },
    ],
  };
  mockHooks.waitForEvent = async () => true;
  const summary = await executeSuite(suite, { fail_fast: true });
  resetHooks();
  assert.equal(summary.total, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.passed, 0);
}

function testSuiteValidationErrorsAreIndexed(): void {
  const badSuite = {
    suite: "bad-suite",
    config: baseConfig(),
    tests: [{ name: "BrokenOne" }],
  };
  try {
    validateMetadata(badSuite);
  } catch (exc: any) {
    const msg = String(exc?.message ?? exc);
    assert.match(msg, /Test 0 \(BrokenOne\)/);
    assert.match(msg, /steps must be a non-empty list/);
    return;
  }
  throw new Error("expected suite validation error");
}

function testRetryValidationRules(): void {
  const badRetry = {
    suite: "bad-retry",
    config: baseConfig(),
    tests: [
      {
        name: "ok",
        steps: [
          {
            action: "sendEmail",
            input: { file: "x", lob: "RC", mailbox: "NA_INGESTION_RC" },
            output: "emailSubject",
          },
          { action: "getSubmissionId", input: {}, output: "submissionId" },
        ],
      },
    ],
    retry: { enabled: true, max_attempts: 0 },
  };
  try {
    validateMetadata(badRetry);
  } catch (exc: any) {
    assert.match(String(exc?.message ?? exc), /retry.max_attempts must be an integer >= 1/);
    return;
  }
  throw new Error("expected retry validation to fail");
}

async function main(): Promise<void> {
  await testFailFastFalseContinues();
  await testFailFastTrueStops();
  testSuiteValidationErrorsAreIndexed();
  testRetryValidationRules();
  console.log("SUITE FAIL-FAST + VALIDATION TESTS OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
