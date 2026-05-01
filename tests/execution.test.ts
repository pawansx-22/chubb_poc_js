import { afterEach, describe, expect, it } from "vitest";
import { Context } from "../src/core/context.js";
import { executeWorkflow, resolveInput } from "../src/core/executor.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

describe("executor", () => {
  afterEach(() => resetHooks());

  it("resolveInput substitutes context strings", () => {
    const ctx = new Context();
    ctx.set("submissionId", "SUB999");
    const out = resolveInput({ stage: "100", ref: "$context.submissionId" }, ctx);
    expect(out).toEqual({ stage: "100", ref: "SUB999" });
  });

  it("resolveInput passthrough", () => {
    const ctx = new Context();
    expect(resolveInput({ a: 1, b: "plain" }, ctx)).toEqual({ a: 1, b: "plain" });
  });

  it("executeWorkflow minimal happy path", async () => {
    mockHooks.waitForEvent = async () => true;
    const metadata = {
      workflow: "test",
      executionMode: "full",
      config: {},
      steps: [
        { action: "getSubmissionId", input: { submissionId: "SUB-TEST-1" } },
        { action: "validateKafka", input: { stage: "100", timeoutMs: 300000 } },
      ],
    };
    await executeWorkflow(metadata);
  });

  it("executeWorkflow unknown action raises", async () => {
    await expect(
      executeWorkflow({ steps: [{ action: "notARealAction", input: {} }] }),
    ).rejects.toThrow(/Unknown action: notARealAction/);
  });

  it("executeWorkflow step failure raises", async () => {
    await expect(
      executeWorkflow({ steps: [{ action: "sendEmail", input: {} }] }),
    ).rejects.toThrow(/missing required input/);
  });

  it("executeWorkflow does not mutate metadata", async () => {
    mockHooks.sendEmailApi = async () => "SUB-MOCK";
    const metadata = {
      steps: [
        {
          action: "sendEmail",
          input: { file: "f", mailbox: "NA_INGESTION_RC", extra: { nested: 1 } },
        },
      ],
    };
    const snapshot = JSON.parse(JSON.stringify(metadata));
    await executeWorkflow(metadata);
    expect(metadata).toEqual(snapshot);
  });

  it("executeWorkflow with dump_context=true", async () => {
    await executeWorkflow(
      { steps: [{ action: "getSubmissionId", input: { submissionId: "SUB-TEST-2" } }] },
      { dump_context: true },
    );
  });
});
