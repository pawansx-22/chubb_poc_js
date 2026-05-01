import * as assert from "node:assert/strict";
import { Context } from "../src/core/context.js";
import { actionMap } from "../src/actions/actions.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

async function main(): Promise<void> {
  const ctx = new Context();

  mockHooks.sendEmailApi = async () => "SUB-FROM-API";
  mockHooks.waitForEvent = async () => true;

  const r1 = await actionMap.sendEmail(
    { action: "sendEmail", input: { file: "test-email", mailbox: "NA_INGESTION_RC" } },
    ctx,
  );
  assert.equal(r1.dummy, "send_email");
  assert.equal(r1.submissionId, "SUB-FROM-API");

  const sid = await actionMap.getSubmissionId({ action: "getSubmissionId" }, ctx);
  assert.equal(sid, "SUB-FROM-API");

  const r2 = await actionMap.validateKafka(
    { action: "validateKafka", input: { stage: "100", timeoutMs: 300000 } },
    ctx,
  );
  assert.equal(r2, true);

  const r3 = await actionMap.validateKafkaJson(
    {
      action: "validateKafkaJson",
      input: { stage: "1200", timeoutMs: 300000, goldenFile: "1200.json" },
    },
    ctx,
  );
  assert.equal(r3.dummy, "validate_kafka_json");

  const r4 = await actionMap.uiIntake(
    { action: "uiIntake", input: { operation: "openSDW" } },
    ctx,
  );
  assert.equal(r4.submissionId, "SUB-FROM-API");

  resetHooks();

  console.log("--- error path (expect [ACTION ERROR] + re-raise) ---");
  try {
    await actionMap.sendEmail({ action: "sendEmail", input: {} }, ctx);
  } catch (e: any) {
    console.log("caught:", e?.constructor?.name ?? "Error", "-", e?.message ?? e);
  }

  console.log("ALL TESTS OK");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
