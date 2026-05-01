import { Context } from "../core/context.js";
import * as mockUtility from "./mockUtility.js";

type StepDict = Record<string, any>;
export type ActionFn = (step: StepDict, context: Context) => Promise<any>;

function logActionErrors(fn: ActionFn): ActionFn {
  return async (step, ctx) => {
    try {
      return await fn(step, ctx);
    } catch (e: any) {
      console.log(`[ACTION ERROR] ${e?.message ?? e}`);
      throw e;
    }
  };
}

function inputDict(step: StepDict, action: string): Record<string, any> {
  if (step.input === undefined || step.input === null) {
    throw new Error(`Step ${action}: missing required input input`);
  }
  const inp = step.input;
  if (typeof inp !== "object" || Array.isArray(inp)) {
    throw new Error(`Step ${action}: missing required input input`);
  }
  return inp;
}

function requireKey(inp: Record<string, any>, action: string, field: string): void {
  if (inp[field] === undefined || inp[field] === null) {
    throw new Error(`Step ${action}: missing required input ${field}`);
  }
}

function isPlainObject(v: any): boolean {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export const sendEmail: ActionFn = logActionErrors(async (step, context) => {
  console.log("[ACTION] send_email started");
  console.log("[ACTION VALIDATION] checking inputs");
  if (!isPlainObject(step)) {
    throw new Error("Step send_email: missing required input input");
  }
  const inp = inputDict(step, "send_email");
  requireKey(inp, "send_email", "file");
  requireKey(inp, "send_email", "mailbox");
  console.log("[ACTION -> API]");
  const submissionId = await mockUtility.sendEmailApi(inp.file);
  context.set("submissionId", submissionId);
  return { dummy: "send_email", input: inp, submissionId };
});

export const getSubmissionId: ActionFn = logActionErrors(async (step, context) => {
  console.log("[ACTION] get_submission_id started");
  console.log("[ACTION VALIDATION] checking inputs");
  let value: string;
  if (context.has("submissionId")) {
    value = context.get("submissionId");
  } else {
    const inp = isPlainObject(step) && isPlainObject(step.input) ? step.input : {};
    if (typeof inp.submissionId === "string") {
      value = inp.submissionId.trim();
    } else {
      value = (process.env.METADATA_FALLBACK_SUBMISSION_ID ?? "").trim();
    }
    if (!value) {
      throw new Error(
        "Step get_submission_id: no submissionId in context/input and METADATA_FALLBACK_SUBMISSION_ID is not set",
      );
    }
  }
  console.log(`[CONTEXT WRITE] submissionId=${value}`);
  context.set("submissionId", value);
  return value;
});

export const validateKafka: ActionFn = logActionErrors(async (step, context) => {
  console.log("[ACTION] validate_kafka started");
  console.log("[ACTION VALIDATION] checking inputs");
  if (!isPlainObject(step)) {
    throw new Error("Step validate_kafka: missing required input input");
  }
  const inp = inputDict(step, "validate_kafka");
  requireKey(inp, "validate_kafka", "stage");
  requireKey(inp, "validate_kafka", "timeoutMs");
  console.log("[CONTEXT READ] submissionId");
  const submissionId = context.get("submissionId");
  const stage = inp.stage;
  const timeoutMs = inp.timeoutMs;
  if (typeof timeoutMs !== "number" || !Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error("Step validate_kafka: input.timeoutMs must be a positive integer");
  }
  console.log(`[VALIDATE] stage=${stage} for submissionId=${submissionId}`);
  console.log("[ACTION -> POLL]");
  await mockUtility.validateKafkaEvent(submissionId, stage, timeoutMs / 1000);
  return true;
});

export const validateKafkaJson: ActionFn = logActionErrors(async (step, _context) => {
  console.log("[ACTION] validate_kafka_json started");
  console.log("[ACTION VALIDATION] checking inputs");
  if (!isPlainObject(step)) {
    throw new Error("Step validate_kafka_json: missing required input input");
  }
  const inp = inputDict(step, "validate_kafka_json");
  requireKey(inp, "validate_kafka_json", "goldenFile");
  return { dummy: "validate_kafka_json", input: inp };
});

export const uiIntake: ActionFn = logActionErrors(async (step, context) => {
  console.log("[ACTION] ui_intake started");
  console.log("[ACTION VALIDATION] checking inputs");
  if (!isPlainObject(step)) {
    throw new Error("Step ui_intake: missing required input input");
  }
  const inp = inputDict(step, "ui_intake");
  requireKey(inp, "ui_intake", "operation");
  console.log("[CONTEXT READ] submissionId");
  const submissionId = context.get("submissionId");
  console.log(
    `[ACTION] ui_intake operation='${inp.operation}' submissionId='${submissionId}'`,
  );
  return { dummy: "ui_intake", input: inp, submissionId };
});

export const actionMap: Record<string, ActionFn> = {
  sendEmail,
  getSubmissionId,
  validateKafka,
  validateKafkaJson,
  uiIntake,
};
