import { afterEach, describe, expect, it } from "vitest";
import { executeSuite } from "../src/core/executor.js";
import { validateMetadata } from "../src/core/metadataReader.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

afterEach(() => resetHooks());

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

describe("suite fail-fast and validation", () => {
  it("fail_fast=false continues after a failure", async () => {
    mockHooks.waitForEvent = async () => true;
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
    const summary = await executeSuite(suite, { fail_fast: false });
    expect(summary.total).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.passed).toBe(1);
    expect(summary.failures.length).toBe(1);
  });

  it("fail_fast=true stops after first failure", async () => {
    mockHooks.waitForEvent = async () => true;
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
    const summary = await executeSuite(suite, { fail_fast: true });
    expect(summary.total).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.passed).toBe(0);
  });

  it("suite validation errors are indexed", () => {
    const badSuite = {
      suite: "bad-suite",
      config: baseConfig(),
      tests: [{ name: "BrokenOne" }],
    };
    expect(() => validateMetadata(badSuite)).toThrow(/Test 0 \(BrokenOne\).*steps must be a non-empty list/);
  });

  it("retry validation rules", () => {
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
    expect(() => validateMetadata(badRetry)).toThrow(/retry.max_attempts must be an integer >= 1/);
  });
});
