import { afterEach, describe, expect, it } from "vitest";
import { Context } from "../src/core/context.js";
import { actionMap } from "../src/actions/actions.js";
import { hooks as mockHooks, resetHooks } from "../src/actions/mockUtility.js";

describe("action layer", () => {
  afterEach(() => resetHooks());

  it("sendEmail success path returns submissionId from mocked api", async () => {
    mockHooks.sendEmailApi = async () => "SUB-FROM-API";
    mockHooks.waitForEvent = async () => true;
    const ctx = new Context();
    const r1 = await actionMap.sendEmail(
      { action: "sendEmail", input: { file: "test-email", mailbox: "NA_INGESTION_RC" } },
      ctx,
    );
    expect(r1.dummy).toBe("send_email");
    expect(r1.submissionId).toBe("SUB-FROM-API");

    const sid = await actionMap.getSubmissionId({ action: "getSubmissionId" }, ctx);
    expect(sid).toBe("SUB-FROM-API");

    const r2 = await actionMap.validateKafka(
      { action: "validateKafka", input: { stage: "100", timeoutMs: 300000 } },
      ctx,
    );
    expect(r2).toBe(true);

    const r3 = await actionMap.validateKafkaJson(
      { action: "validateKafkaJson", input: { stage: "1200", timeoutMs: 300000, goldenFile: "1200.json" } },
      ctx,
    );
    expect(r3.dummy).toBe("validate_kafka_json");

    const r4 = await actionMap.uiIntake(
      { action: "uiIntake", input: { operation: "openSDW" } },
      ctx,
    );
    expect(r4.submissionId).toBe("SUB-FROM-API");
  });

  it("sendEmail with empty input throws and re-raises", async () => {
    const ctx = new Context();
    await expect(
      actionMap.sendEmail({ action: "sendEmail", input: {} }, ctx),
    ).rejects.toThrow(/missing required input/);
  });
});
