import * as assert from "node:assert/strict";
import { Context } from "../src/core/context.js";
import { executeWorkflow, resolveInput } from "../src/core/executor.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

function testResolveInputSubstitutesContextStrings(): void {
  const ctx = new Context();
  ctx.set("submissionId", "SUB999");
  const out = resolveInput({ stage: "100", ref: "$context.submissionId" }, ctx);
  assert.deepEqual(out, { stage: "100", ref: "SUB999" });
}

function testResolveInputPassthrough(): void {
  const ctx = new Context();
  assert.deepEqual(resolveInput({ a: 1, b: "plain" }, ctx), { a: 1, b: "plain" });
}

async function testExecuteWorkflowMinimalHappyPath(): Promise<void> {
  const metadata = {
    workflow: "test",
    executionMode: "full",
    config: {},
    steps: [
      { action: "getSubmissionId", input: { submissionId: "SUB-TEST-1" } },
      { action: "validateKafka", input: { stage: "100", timeoutMs: 300000 } },
    ],
  };
  mockHooks.waitForEvent = async () => true;
  await executeWorkflow(metadata);
  resetHooks();
}

async function testExecuteWorkflowUnknownActionRaises(): Promise<void> {
  try {
    await executeWorkflow({ steps: [{ action: "notARealAction", input: {} }] });
  } catch (e: any) {
    assert.match(String(e?.message ?? e), /Unknown action: notARealAction/);
    return;
  }
  throw new Error("expected Exception");
}

async function testExecuteWorkflowStepFailureRaises(): Promise<void> {
  try {
    await executeWorkflow({ steps: [{ action: "sendEmail", input: {} }] });
  } catch {
    return;
  }
  throw new Error("expected Exception from sendEmail validation");
}

async function testExecuteWorkflowDoesNotMutateMetadata(): Promise<void> {
  const metadata = {
    steps: [
      {
        action: "sendEmail",
        input: { file: "f", mailbox: "NA_INGESTION_RC", extra: { nested: 1 } },
      },
    ],
  };
  const snapshot = JSON.parse(JSON.stringify(metadata));
  mockHooks.sendEmailApi = async () => "SUB-MOCK";
  await executeWorkflow(metadata);
  assert.deepEqual(metadata, snapshot);
  resetHooks();
}

async function main(): Promise<void> {
  testResolveInputSubstitutesContextStrings();
  testResolveInputPassthrough();
  console.log("resolve_input tests OK");

  await testExecuteWorkflowMinimalHappyPath();
  console.log("execute_workflow minimal happy path OK");

  await testExecuteWorkflowUnknownActionRaises();
  console.log("unknown action raises OK");

  await testExecuteWorkflowStepFailureRaises();
  console.log("step failure raises OK");

  await testExecuteWorkflowDoesNotMutateMetadata();
  console.log("metadata immutability OK");

  console.log("--- execute_workflow with dump_context=true ---");
  await executeWorkflow(
    { steps: [{ action: "getSubmissionId", input: { submissionId: "SUB-TEST-2" } }] },
    { dump_context: true },
  );
  console.log("dump_context OK");

  console.log("ALL TESTS OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
