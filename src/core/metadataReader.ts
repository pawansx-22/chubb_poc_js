import * as fs from "node:fs";
import {
  CONFIG_KEYS,
  EXECUTION_MODES,
  MAILBOX_KEYS,
  STAGES_UI_INTAKE,
  STAGES_VALIDATE_KAFKA,
  STAGES_VALIDATE_KAFKA_JSON,
  STAGE_TO_GOLDEN_FILE,
  STEP_REFERENCE_KEYS,
  TEMPLATE_ACTIONS,
  UI_INTAKE_OPERATIONS,
} from "./workflowRules.js";

const ROOT_KEYS_OPERATIONAL = ["workflow", "executionMode", "config", "steps"] as const;
const ROOT_KEYS_SUITE = ["suite", "config", "tests"] as const;

const STRICT_STEP_ACTIONS: ReadonlySet<string> = new Set([
  "sendEmail",
  "getSubmissionId",
  "validateKafka",
  "validateKafkaJson",
  "uiIntake",
]);

export interface LoadOpts {
  allow_placeholders?: boolean;
}

export function loadMetadata(filePath: string, opts: LoadOpts = {}): any {
  console.error("[DEBUG] loading metadata");
  const text = fs.readFileSync(filePath, "utf-8");
  let metadata: any;
  try {
    metadata = JSON.parse(text);
  } catch (e: any) {
    throw new Error(`Invalid JSON in ${filePath}: ${e?.message ?? e}`);
  }
  console.error("[DEBUG] calling validation");
  validateMetadata(metadata, undefined, { allow_placeholders: !!opts.allow_placeholders });
  console.error("[DEBUG] calling normalization");
  return normalizeMetadata(metadata);
}

export function checkPlaceholders(obj: unknown, allowPlaceholders: boolean): void {
  if (Array.isArray(obj)) {
    for (const item of obj) checkPlaceholders(item, allowPlaceholders);
    return;
  }
  if (obj !== null && typeof obj === "object") {
    for (const v of Object.values(obj as Record<string, unknown>)) {
      checkPlaceholders(v, allowPlaceholders);
    }
    return;
  }
  if (typeof obj === "string") {
    if (!allowPlaceholders && obj.includes("<") && obj.includes(">")) {
      throw new Error(`metadata contains placeholder-like string: '${obj}'`);
    }
  }
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function mustBeStr(value: unknown, ctx: string, allowEmpty = false): asserts value is string {
  if (typeof value !== "string") throw new Error(`${ctx} must be a string`);
  if (!allowEmpty && !value.trim()) throw new Error(`${ctx} must not be empty`);
}

function isPlaceholder(value: string): boolean {
  const s = value.trim();
  return s.length >= 2 && s.startsWith("<") && s.endsWith(">");
}

function mustBeDict(value: unknown, ctx: string): Record<string, any> {
  if (!isPlainObject(value)) throw new Error(`${ctx} must be a JSON object`);
  return value;
}

function pyRepr(s: string): string {
  return `'${s}'`;
}

function pyReprList(items: readonly string[]): string {
  const sorted = [...items].sort();
  return `[${sorted.map(pyRepr).join(", ")}]`;
}

function validateTemplateRoot(metadata: Record<string, any>): void {
  for (const key of ROOT_KEYS_OPERATIONAL) {
    if (!(key in metadata)) throw new Error(`missing required key: ${pyRepr(key)}`);
  }
  if ("_schema_version" in metadata) mustBeStr(metadata._schema_version, "_schema_version");
  if ("_description" in metadata) mustBeStr(metadata._description, "_description");
  const wf = metadata.workflow;
  if (typeof wf !== "string") throw new Error("workflow must be a string");
  if (!wf.trim()) throw new Error("workflow must not be empty");
  if (wf.includes("<") || wf.includes(">")) {
    throw new Error("workflow must not contain '<' or '>'");
  }
  console.error("[VALIDATION] workflow validated");
  const em = metadata.executionMode;
  if (typeof em !== "string") throw new Error("executionMode must be a string");
  if (!EXECUTION_MODES.has(em)) {
    throw new Error(`executionMode must be 'full' or 'stage-only', got '${em}'`);
  }
  console.error("[VALIDATION] executionMode validated");
  if (!isPlainObject(metadata.config)) throw new Error("config must be a dictionary");
  console.error("[VALIDATION] config validated");
  const steps = metadata.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error("steps must be a non-empty list");
  }
}

function validateSuiteRoot(metadata: Record<string, any>): void {
  for (const key of ROOT_KEYS_SUITE) {
    if (!(key in metadata)) throw new Error(`missing required key: ${pyRepr(key)}`);
  }
  mustBeStr(metadata.suite, "suite");
  if ("executionMode" in metadata) {
    const em = metadata.executionMode;
    if (typeof em !== "string") throw new Error("executionMode must be a string");
    if (!EXECUTION_MODES.has(em)) {
      throw new Error(`executionMode must be 'full' or 'stage-only', got '${em}'`);
    }
  }
  if (!isPlainObject(metadata.config)) throw new Error("config must be a dictionary");
  const tests = metadata.tests;
  if (!Array.isArray(tests) || tests.length === 0) {
    throw new Error("tests must be a non-empty list");
  }
  if ("parallel" in metadata && typeof metadata.parallel !== "boolean") {
    throw new Error("parallel must be a boolean");
  }
  if ("max_workers" in metadata) {
    const mw = metadata.max_workers;
    if (typeof mw !== "number" || !Number.isInteger(mw) || mw < 1) {
      throw new Error("max_workers must be an integer >= 1");
    }
  }
  if ("allure" in metadata) {
    const allureCfg = mustBeDict(metadata.allure, "allure");
    if ("enabled" in allureCfg && typeof allureCfg.enabled !== "boolean") {
      throw new Error("allure.enabled must be a boolean");
    }
    if ("results_dir" in allureCfg) mustBeStr(allureCfg.results_dir, "allure.results_dir");
  }
  if ("retry" in metadata) {
    const retryCfg = mustBeDict(metadata.retry, "retry");
    if ("enabled" in retryCfg && typeof retryCfg.enabled !== "boolean") {
      throw new Error("retry.enabled must be a boolean");
    }
    if ("max_attempts" in retryCfg) {
      const a = retryCfg.max_attempts;
      if (typeof a !== "number" || !Number.isInteger(a) || a < 1) {
        throw new Error("retry.max_attempts must be an integer >= 1");
      }
    }
    if ("backoff_seconds" in retryCfg) {
      const b = retryCfg.backoff_seconds;
      if (typeof b !== "number" || b < 0) {
        throw new Error("retry.backoff_seconds must be a number >= 0");
      }
    }
  }
}

function validateConfigNotes(notes: unknown): void {
  const ctx = "_config_notes";
  const doc = mustBeDict(notes, ctx);
  const keys = Object.keys(doc);
  const docKeySet = new Set(keys);
  if (docKeySet.size !== CONFIG_KEYS.size || ![...CONFIG_KEYS].every((k) => docKeySet.has(k))) {
    throw new Error(
      `${ctx} must contain exactly keys ${pyReprList([...CONFIG_KEYS])}, got ${pyReprList(keys)}`,
    );
  }
  for (const key of CONFIG_KEYS) mustBeStr(doc[key], `${ctx}.${key}`);
}

function validateStepReference(ref: unknown): void {
  const ctx = "_step_reference";
  const doc = mustBeDict(ref, ctx);
  const docKeys = new Set(Object.keys(doc));
  const missing = [...STEP_REFERENCE_KEYS].filter((k) => !docKeys.has(k));
  if (missing.length) throw new Error(`${ctx} missing keys: ${pyReprList(missing)}`);
  const extra = [...docKeys].filter((k) => !STEP_REFERENCE_KEYS.has(k));
  if (extra.length) throw new Error(`${ctx} has unknown keys: ${pyReprList(extra)}`);
  mustBeStr(doc._overview, `${ctx}._overview`);
  for (const key of [
    "available_actions",
    "mailbox_options",
    "uiIntake_operations",
    "stage_timeouts",
    "complexity_tiers",
  ]) {
    mustBeDict(doc[key], `${ctx}.${key}`);
  }
}

function validateConfigObject(config: unknown): void {
  const ctx = "config";
  const doc = mustBeDict(config, ctx);
  const docKeys = new Set(Object.keys(doc));
  const missing = [...CONFIG_KEYS].filter((k) => !docKeys.has(k));
  if (missing.length) throw new Error(`${ctx} missing keys: ${pyReprList(missing)}`);
  const extra = [...docKeys].filter((k) => !CONFIG_KEYS.has(k));
  if (extra.length) throw new Error(`${ctx} has unknown keys: ${pyReprList(extra)}`);
  for (const key of CONFIG_KEYS) {
    if (key === "compareFields") continue;
    mustBeStr(doc[key], `${ctx}.${key}`);
  }
  const cf = doc.compareFields;
  if (!Array.isArray(cf) || cf.length === 0) {
    throw new Error(`${ctx}.compareFields must be a non-empty array`);
  }
  cf.forEach((item, j) => mustBeStr(item, `${ctx}.compareFields[${j}]`));
}

function stepActionLabel(step: unknown): string {
  if (!isPlainObject(step)) return "?";
  const a = step.action;
  return typeof a === "string" && a.trim() ? a : "?";
}

function stepMsg(i: number, label: string, detail: string): string {
  return `Step ${i} (${label}): ${detail}`;
}

function strictValidateStepRules(i: number, step: Record<string, any>, action: string): void {
  if (action === "sendEmail") {
    if (step.input === undefined || step.input === null) {
      throw new Error(stepMsg(i, action, "missing input"));
    }
    const inp = step.input;
    if (!isPlainObject(inp)) throw new Error(stepMsg(i, action, "input must be a JSON object"));
    if (inp.file === undefined || inp.file === null) {
      throw new Error(stepMsg(i, action, "missing input.file"));
    }
    const fileVal = inp.file;
    if (typeof fileVal !== "string") {
      throw new Error(stepMsg(i, action, "input.file must be a string"));
    }
    if (fileVal.includes("<") || fileVal.includes(">")) {
      throw new Error(stepMsg(i, action, "input.file must not contain '<' or '>'"));
    }
    if (inp.mailbox === undefined || inp.mailbox === null) {
      throw new Error(stepMsg(i, action, "missing input.mailbox"));
    }
  } else if (action === "validateKafka") {
    if (step.stage === undefined || step.stage === null) {
      throw new Error(stepMsg(i, action, "missing stage"));
    }
    if (step.input === undefined || step.input === null) {
      throw new Error(stepMsg(i, action, "missing input"));
    }
    const inp = step.input;
    if (!isPlainObject(inp)) throw new Error(stepMsg(i, action, "input must be a JSON object"));
    if (inp.stage === undefined || inp.stage === null) {
      throw new Error(stepMsg(i, action, "missing input.stage"));
    }
    if (inp.timeoutMs === undefined || inp.timeoutMs === null) {
      throw new Error(stepMsg(i, action, "missing input.timeoutMs"));
    }
  } else if (action === "validateKafkaJson") {
    if (step.input === undefined || step.input === null) {
      throw new Error(stepMsg(i, action, "missing input"));
    }
    const inp = step.input;
    if (!isPlainObject(inp)) throw new Error(stepMsg(i, action, "input must be a JSON object"));
    if (inp.goldenFile === undefined || inp.goldenFile === null) {
      throw new Error(stepMsg(i, action, "missing input.goldenFile"));
    }
  } else if (action === "uiIntake") {
    if (step.input === undefined || step.input === null) {
      throw new Error(stepMsg(i, action, "missing input"));
    }
    const inp = step.input;
    if (!isPlainObject(inp)) throw new Error(stepMsg(i, action, "input must be a JSON object"));
    if (inp.operation === undefined || inp.operation === null) {
      throw new Error(stepMsg(i, action, "missing input.operation"));
    }
  }
}

function validateStepInput(
  step: Record<string, any>,
  i: number,
  action: string,
  requiredKeys: ReadonlySet<string>,
): Record<string, any> {
  if (!("input" in step)) throw new Error(stepMsg(i, action, "missing input"));
  const inp = mustBeDict(step.input, stepMsg(i, action, "input"));
  const keys = new Set(Object.keys(inp));
  const missing = [...requiredKeys].filter((k) => !keys.has(k));
  if (missing.length) {
    throw new Error(stepMsg(i, action, `input missing keys: ${pyReprList(missing)}`));
  }
  const extra = [...keys].filter((k) => !requiredKeys.has(k));
  if (extra.length) {
    throw new Error(stepMsg(i, action, `input has unknown keys: ${pyReprList(extra)}`));
  }
  return inp;
}

function observedStepAction(step: unknown): string {
  if (!isPlainObject(step)) {
    return `not a JSON object (got ${typeof step})`;
  }
  if (step.action === undefined || step.action === null) {
    const otherKeys = Object.keys(step).filter((k) => k !== "action").map(pyRepr);
    const hint = otherKeys.length ? `; other keys: [${otherKeys.join(", ")}]` : "";
    return `missing or null 'action'${hint}`;
  }
  const a = step.action;
  if (typeof a !== "string") {
    return `'action' is not a string (got ${typeof a}: ${JSON.stringify(a)})`;
  }
  return pyRepr(a);
}

function validateStepOrder(steps: any[]): void {
  if (steps.length < 2) {
    throw new Error(
      "step order invalid: at least two steps required (first sendEmail, second getSubmissionId)",
    );
  }
  const first = steps[0];
  const second = steps[1];
  if (!isPlainObject(first) || first.action !== "sendEmail") {
    const msg =
      stepMsg(0, stepActionLabel(first), "must be action 'sendEmail' (step order)") +
      "; observed: " +
      observedStepAction(first);
    throw new Error(msg);
  }
  if (!isPlainObject(second) || second.action !== "getSubmissionId") {
    const msg =
      stepMsg(1, stepActionLabel(second), "must be action 'getSubmissionId' (step order)") +
      "; observed: " +
      observedStepAction(second);
    throw new Error(msg);
  }
}

function validateSteps(steps: any[], actionMap: ReadonlySet<string>): void {
  validateStepOrder(steps);
  console.error("[VALIDATION] step order validated");

  steps.forEach((step, i) => {
    const lbl = stepActionLabel(step);
    if (!isPlainObject(step)) throw new Error(stepMsg(i, lbl, "must be a JSON object"));
    if (step.action === undefined || step.action === null) {
      throw new Error(stepMsg(i, lbl, "missing action"));
    }
    const action = step.action;
    if (typeof action !== "string" || !action.trim()) {
      throw new Error(stepMsg(i, lbl, "action must be a non-empty string"));
    }
    console.error(`[VALIDATION] Step ${i} action: ${action}`);
    if (!actionMap.has(action)) {
      throw new Error(stepMsg(i, action, `action '${action}' is not defined in action_map`));
    }
    if (STRICT_STEP_ACTIONS.has(action)) strictValidateStepRules(i, step, action);
    if (!TEMPLATE_ACTIONS.has(action)) return;

    if (action === "sendEmail") {
      const inp = validateStepInput(step, i, action, new Set(["file", "lob", "mailbox"]));
      mustBeStr(inp.file, stepMsg(i, action, "input.file"));
      mustBeStr(inp.lob, stepMsg(i, action, "input.lob"));
      mustBeStr(inp.mailbox, stepMsg(i, action, "input.mailbox"));
      if (!MAILBOX_KEYS.has(inp.mailbox) && !isPlaceholder(inp.mailbox)) {
        throw new Error(
          stepMsg(
            i,
            action,
            `input.mailbox must be one of ${pyReprList([...MAILBOX_KEYS])} or a <PLACEHOLDER>, got '${inp.mailbox}'`,
          ),
        );
      }
      if (!("output" in step)) throw new Error(stepMsg(i, action, "missing output"));
      mustBeStr(step.output, stepMsg(i, action, "output"));
      if ("stage" in step) throw new Error(stepMsg(i, action, "must not have 'stage'"));
    } else if (action === "getSubmissionId") {
      if ("input" in step && step.input !== null) {
        mustBeDict(step.input, stepMsg(i, action, "input"));
      }
      if (!("output" in step)) throw new Error(stepMsg(i, action, "missing output"));
      mustBeStr(step.output, stepMsg(i, action, "output"));
      if ("stage" in step) throw new Error(stepMsg(i, action, "must not have 'stage'"));
    } else if (action === "validateKafka") {
      if (!("stage" in step)) throw new Error(stepMsg(i, action, "missing stage"));
      mustBeStr(step.stage, stepMsg(i, action, "stage"));
      if (!STAGES_VALIDATE_KAFKA.has(step.stage)) {
        throw new Error(
          stepMsg(
            i,
            action,
            `stage must be one of ${pyReprList([...STAGES_VALIDATE_KAFKA])}, got '${step.stage}'`,
          ),
        );
      }
      const inp = validateStepInput(step, i, action, new Set(["stage", "timeoutMs"]));
      mustBeStr(inp.stage, stepMsg(i, action, "input.stage"));
      if (inp.stage !== step.stage) {
        throw new Error(
          stepMsg(i, action, `input.stage must match stage ('${step.stage}' vs '${inp.stage}')`),
        );
      }
      if (!STAGES_VALIDATE_KAFKA.has(inp.stage)) {
        throw new Error(
          stepMsg(i, action, `input.stage must be one of ${pyReprList([...STAGES_VALIDATE_KAFKA])}`),
        );
      }
      if (typeof inp.timeoutMs !== "number" || !Number.isInteger(inp.timeoutMs)) {
        throw new Error(stepMsg(i, action, "input.timeoutMs must be an integer"));
      }
      if (!("output" in step)) throw new Error(stepMsg(i, action, "missing output"));
      mustBeStr(step.output, stepMsg(i, action, "output"));
    } else if (action === "validateKafkaJson") {
      if (!("stage" in step)) throw new Error(stepMsg(i, action, "missing stage"));
      mustBeStr(step.stage, stepMsg(i, action, "stage"));
      if (!STAGES_VALIDATE_KAFKA_JSON.has(step.stage)) {
        throw new Error(
          stepMsg(
            i,
            action,
            `stage must be one of ${pyReprList([...STAGES_VALIDATE_KAFKA_JSON])}, got '${step.stage}'`,
          ),
        );
      }
      const inp = validateStepInput(step, i, action, new Set(["stage", "timeoutMs", "goldenFile"]));
      mustBeStr(inp.stage, stepMsg(i, action, "input.stage"));
      if (inp.stage !== step.stage) {
        throw new Error(
          stepMsg(i, action, `input.stage must match stage ('${step.stage}' vs '${inp.stage}')`),
        );
      }
      if (typeof inp.timeoutMs !== "number" || !Number.isInteger(inp.timeoutMs)) {
        throw new Error(stepMsg(i, action, "input.timeoutMs must be an integer"));
      }
      mustBeStr(inp.goldenFile, stepMsg(i, action, "input.goldenFile"));
      const expected = STAGE_TO_GOLDEN_FILE[step.stage];
      if (expected && inp.goldenFile !== expected) {
        throw new Error(
          stepMsg(
            i,
            action,
            `input.goldenFile for stage '${step.stage}' must be '${expected}', got '${inp.goldenFile}'`,
          ),
        );
      }
      if (!("output" in step)) throw new Error(stepMsg(i, action, "missing output"));
      mustBeStr(step.output, stepMsg(i, action, "output"));
    } else if (action === "uiIntake") {
      if (!("stage" in step)) throw new Error(stepMsg(i, action, "missing stage"));
      mustBeStr(step.stage, stepMsg(i, action, "stage"));
      if (!STAGES_UI_INTAKE.has(step.stage)) {
        throw new Error(
          stepMsg(i, action, `stage must be one of ${pyReprList([...STAGES_UI_INTAKE])}, got '${step.stage}'`),
        );
      }
      const inp = validateStepInput(step, i, action, new Set(["operation"]));
      const op = inp.operation;
      mustBeStr(op, stepMsg(i, action, "input.operation"));
      if (!UI_INTAKE_OPERATIONS.has(op)) {
        throw new Error(
          stepMsg(
            i,
            action,
            `input.operation must be one of ${pyReprList([...UI_INTAKE_OPERATIONS])}, got '${op}'`,
          ),
        );
      }
      if ("output" in step && step.output !== null) {
        mustBeStr(step.output, stepMsg(i, action, "output"));
      }
    }
  });

  console.error("[VALIDATION] steps validated");
}

export function validateMetadata(
  metadata: any,
  actionMap?: ReadonlySet<string>,
  opts: LoadOpts = {},
): void {
  const allowPlaceholders = !!opts.allow_placeholders;
  const am = actionMap ?? new Set([...TEMPLATE_ACTIONS]);
  console.error("[DEBUG] Entering validation");
  if (!isPlainObject(metadata)) throw new Error("metadata must be a JSON object");
  console.error("[VALIDATION] placeholder check running");
  checkPlaceholders(metadata, allowPlaceholders);
  console.error("[VALIDATION] placeholders validated");
  const isSuite = "tests" in metadata;
  if (isSuite) {
    validateSuiteRoot(metadata);
    validateConfigObject(metadata.config);
    console.error("[VALIDATION] suite config validated");
    metadata.tests.forEach((test: any, i: number) => {
      if (!isPlainObject(test)) throw new Error(`Test ${i}: test must be a JSON object`);
      const name = test.name;
      mustBeStr(name, `Test ${i} name`);
      const steps = test.steps;
      if (!Array.isArray(steps) || steps.length === 0) {
        throw new Error(`Test ${i} (${name}): steps must be a non-empty list`);
      }
      try {
        validateSteps(steps, am);
      } catch (exc: any) {
        throw new Error(`Test ${i} (${name}): ${exc?.message ?? exc}`);
      }
    });
  } else {
    validateTemplateRoot(metadata);
    if ("_config_notes" in metadata) {
      validateConfigNotes(metadata._config_notes);
      console.error("[VALIDATION] config notes validated");
    }
    if ("_step_reference" in metadata) {
      validateStepReference(metadata._step_reference);
      console.error("[VALIDATION] step reference validated");
    }
    validateConfigObject(metadata.config);
    console.error("[VALIDATION] config object validated");
    validateSteps(metadata.steps, am);
  }
}

export function normalizeMetadata(metadata: any): any {
  if (!isPlainObject(metadata)) throw new Error("metadata must be a JSON object");
  const out: Record<string, any> = JSON.parse(JSON.stringify(metadata));
  if (out.input === undefined || out.input === null) out.input = {};

  const normalizeSteps = (steps: any): void => {
    if (!Array.isArray(steps)) return;
    steps.forEach((step: any, i: number) => {
      if (!isPlainObject(step)) return;
      if (step.input === undefined || step.input === null) step.input = {};
      if (!("id" in step)) step.id = i;
    });
  };

  normalizeSteps(out.steps);
  if (Array.isArray(out.tests)) {
    for (const test of out.tests) {
      if (!isPlainObject(test)) continue;
      normalizeSteps(test.steps);
    }
  }
  return out;
}

export function cleanMetadata(metadata: any): Record<string, any> {
  if (!isPlainObject(metadata)) throw new Error("metadata must be a JSON object");
  const allowedTop = ["workflow", "executionMode", "config", "steps"] as const;
  const out: Record<string, any> = {};
  for (const k of allowedTop) {
    if (k in metadata) out[k] = JSON.parse(JSON.stringify(metadata[k]));
  }
  if (Array.isArray(out.steps)) {
    for (const step of out.steps) {
      if (!isPlainObject(step)) continue;
      delete step._note;
    }
  }
  console.log("[CLEAN] execution metadata prepared (non-execution fields removed)");
  return out;
}
