import * as assert from "node:assert/strict";
import * as executor from "../src/core/executor.js";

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

async function retryablePassesOnSecondAttempt(): Promise<void> {
  const suite = {
    suite: "retry-pass",
    parallel: false,
    retry: { enabled: true, max_attempts: 2, backoff_seconds: 0 },
    config: config(),
    tests: [
      {
        name: "flaky",
        steps: [
          { action: "getSubmissionId", input: { submissionId: "SUB-OK" }, output: "submissionId" },
        ],
      },
    ],
  };
  let calls = 0;
  executor.hooks.executeWorkflowForSteps = async () => {
    calls += 1;
    if (calls === 1) throw new Error("Event poll timed out after 15s");
  };
  const summary = await executor.executeSuite(suite);
  executor.resetHooks();
  assert.equal(summary.failed, 0);
  assert.equal(summary.passed, 1);
}

async function nonRetryableFailsImmediately(): Promise<void> {
  const suite = {
    suite: "retry-fail-fast-nonretryable",
    parallel: false,
    retry: { enabled: true, max_attempts: 3, backoff_seconds: 0 },
    config: config(),
    tests: [{ name: "bad-input", steps: [{ action: "sendEmail", input: {} }] }],
  };
  const summary = await executor.executeSuite(suite);
  assert.equal(summary.failed, 1);
  assert.equal(summary.failures[0].attempt_count, 1);
}

async function parallelRetryableFailureExhaustsAttempts(): Promise<void> {
  const suite = {
    suite: "retry-parallel",
    parallel: true,
    max_workers: 2,
    retry: { enabled: true, max_attempts: 2, backoff_seconds: 0 },
    config: config(),
    tests: [
      {
        name: "always-timeout",
        steps: [{ action: "getSubmissionId", input: { submissionId: "SUB-X" }, output: "submissionId" }],
      },
      {
        name: "good",
        steps: [{ action: "getSubmissionId", input: { submissionId: "SUB-Y" }, output: "submissionId" }],
      },
    ],
  };
  executor.hooks.executeWorkflowForSteps = async (_steps, _ctx, opts = {}) => {
    if (opts.test_name === "always-timeout") {
      throw new Error("Event poll timed out after 15s");
    }
  };
  const summary = await executor.executeSuite(suite);
  executor.resetHooks();
  assert.equal(summary.total, 2);
  assert.equal(summary.failed, 1);
  const fail = summary.failures[0];
  assert.equal(fail.attempt_count, 2);
  assert.match(String(fail.last_error).toLowerCase(), /timed out/);
}

async function main(): Promise<void> {
  await retryablePassesOnSecondAttempt();
  await nonRetryableFailsImmediately();
  await parallelRetryableFailureExhaustsAttempts();
  console.log("RETRY TESTS OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
