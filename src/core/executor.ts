import { Context } from "./context.js";
import { actionMap } from "../actions/actions.js";
import { AllureRecorder } from "../reporting/allureRecorder.js";
import type {
  NormalizedRetryConfig,
  RetryConfigInput,
  SuiteFailureSummary,
  SuiteSummary,
  TestResult,
} from "./types.js";

const CONTEXT_PREFIX = "$context.";

export function normalizeRetryConfig(retryCfg: unknown): NormalizedRetryConfig {
  if (retryCfg === null || retryCfg === undefined || typeof retryCfg !== "object") {
    return { enabled: false, max_attempts: 1, backoff_seconds: 0 };
  }
  const cfg = retryCfg as RetryConfigInput;
  const enabled = !!cfg.enabled;
  let maxAttempts = Number.isFinite(cfg.max_attempts)
    ? Math.trunc(Number(cfg.max_attempts))
    : 1;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) maxAttempts = 1;
  let backoff = Number.isFinite(cfg.backoff_seconds) ? Number(cfg.backoff_seconds) : 0;
  if (backoff < 0) backoff = 0;
  if (!enabled) maxAttempts = 1;
  return { enabled, max_attempts: maxAttempts, backoff_seconds: backoff };
}

export function isRetryableError(err: Error | string): boolean {
  const msg = (typeof err === "string" ? err : err.message || "").toLowerCase();
  const nonRetryable = [
    "invalid metadata",
    "missing required input",
    "unknown action",
    "must be",
    "validation",
    "action is not defined in action_map",
    "input has unknown keys",
    "input missing keys",
  ];
  if (nonRetryable.some((m) => msg.includes(m))) return false;
  const retryable = [
    "timed out",
    "timeout",
    "event poll timed out",
    "request failed",
    "connection",
    "network",
    "temporarily unavailable",
  ];
  return retryable.some((m) => msg.includes(m));
}

export function resolveInput(inputData: any, context: Context): any {
  if (Array.isArray(inputData)) return inputData.map((i) => resolveInput(i, context));
  if (inputData !== null && typeof inputData === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(inputData)) out[k] = resolveInput(v, context);
    return out;
  }
  if (typeof inputData === "string" && inputData.startsWith(CONTEXT_PREFIX)) {
    const key = inputData.slice(CONTEXT_PREFIX.length);
    const value = context.get(key);
    console.log(`[RESOLVE] ${key}=${formatValue(value)}`);
    return value;
  }
  return inputData;
}

function formatValue(value: any): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface ExecuteWorkflowOpts {
  dump_context?: boolean;
}

export async function executeWorkflow(metadata: any, opts: ExecuteWorkflowOpts = {}): Promise<void> {
  console.log("[EXECUTION] starting workflow");
  const context = new Context();
  const steps = metadata?.steps;
  if (!Array.isArray(steps)) throw new Error("Invalid metadata: steps must be list");
  await hooks.executeWorkflowForSteps(steps, context, { config: metadata?.config });
  console.log("[EXECUTION COMPLETE]");
  if (opts.dump_context) context.dump();
}

export interface ExecuteStepsOpts {
  config?: Record<string, any> | null;
  test_name?: string | null;
  allure_recorder?: AllureRecorder | null;
}

async function defaultExecuteWorkflowForSteps(
  steps: any[],
  context: Context,
  opts: ExecuteStepsOpts = {},
): Promise<void> {
  if (!Array.isArray(steps)) throw new Error("Invalid metadata: steps must be list");
  const { config, test_name, allure_recorder } = opts;

  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx];
    const actionName = step.action;
    try {
      if (!(actionName in actionMap)) {
        throw new Error(`Unknown action: ${actionName}`);
      }
      if (test_name) console.log(`[TEST ${test_name}] [STEP ${idx} START] ${actionName}`);
      if (config !== undefined && config !== null && idx === 0) {
        console.log("[STEP CONFIG] shared config loaded");
      }
      console.log(`[STEP ${idx} START] ${actionName}`);

      let resolvedInput: any;
      try {
        resolvedInput = resolveInput(step.input ?? {}, context);
      } catch (e: any) {
        throw new Error(`Step ${idx} (${actionName}) input resolution failed: ${e?.message ?? e}`);
      }
      allure_recorder?.attachJson(`step_${idx}_input`, resolvedInput);

      const stepForAction = deepClone(step);
      stepForAction.input = resolvedInput;
      const details = { action: stepForAction.action, input: resolvedInput };
      console.log(JSON.stringify(details, null, 2));

      const start = Date.now();
      const result = await actionMap[actionName](stepForAction, context);
      const end = Date.now();
      console.log(`[STEP TIME] ${actionName} took ${((end - start) / 1000).toFixed(2)}s`);

      if ("output" in step) {
        if (result === undefined || result === null) {
          throw new Error(`${actionName} did not return value for output`);
        }
        context.set(step.output, result);
      }
      allure_recorder?.attachJson(`step_${idx}_output`, result);
      console.log(`[STEP ${idx} END] ${actionName}`);
    } catch (e: any) {
      console.log(`[STEP ${idx} FAILED] ${actionName} - ${e?.message ?? e}`);
      allure_recorder?.attachText(`step_${idx}_error`, String(e?.message ?? e));
      throw e;
    }
  }
}

export const hooks = {
  executeWorkflowForSteps: defaultExecuteWorkflowForSteps as (
    steps: any[],
    context: Context,
    opts?: ExecuteStepsOpts,
  ) => Promise<void>,
};

export function resetHooks(): void {
  hooks.executeWorkflowForSteps = defaultExecuteWorkflowForSteps;
}

export function executeWorkflowForSteps(
  steps: any[],
  context: Context,
  opts: ExecuteStepsOpts = {},
): Promise<void> {
  return hooks.executeWorkflowForSteps(steps, context, opts);
}

export interface RunSingleTestOpts {
  semaphore?: Semaphore | null;
  allure_enabled?: boolean;
  results_dir?: string;
  dump_context?: boolean;
}

export async function runSingleTest(
  test: any,
  config: Record<string, any>,
  opts: RunSingleTestOpts = {},
): Promise<TestResult> {
  const testName = String(test?.name ?? "unnamed-test");
  const startedAt = Date.now() / 1000;
  const recorder = new AllureRecorder(
    !!opts.allure_enabled,
    opts.results_dir ?? "allure-results",
    testName,
  );

  const execute = async (): Promise<TestResult> => {
    console.log(`[TEST START] ${testName}`);
    const context = new Context();
    try {
      recorder.attachJson("test_meta", { name: testName });
      await hooks.executeWorkflowForSteps(test.steps, context, {
        config,
        test_name: testName,
        allure_recorder: recorder,
      });
      if (opts.dump_context) context.dump();
      recorder.attachText("result", "PASS");
      console.log(`[TEST END] ${testName} status=PASS`);
      return {
        name: testName,
        status: "PASS",
        error: null,
        started_at: startedAt,
        ended_at: Date.now() / 1000,
      };
    } catch (e: any) {
      const errMsg = String(e?.message ?? e);
      recorder.attachText("error", errMsg);
      console.log(`[TEST END] ${testName} status=FAIL error=${errMsg}`);
      return {
        name: testName,
        status: "FAIL",
        error: errMsg,
        started_at: startedAt,
        ended_at: Date.now() / 1000,
      };
    }
  };

  if (opts.semaphore) return opts.semaphore.run(execute);
  return execute();
}

export interface ExecuteWithRetryOpts extends RunSingleTestOpts {
  retry_config: RetryConfigInput | null | undefined;
}

export async function executeWithRetry(
  test: any,
  config: Record<string, any>,
  opts: ExecuteWithRetryOpts,
): Promise<TestResult> {
  const cfg = normalizeRetryConfig(opts.retry_config);
  const testName = String(test?.name ?? "unnamed-test");
  const retryRecorder = new AllureRecorder(
    !!opts.allure_enabled,
    opts.results_dir ?? "allure-results",
    testName,
  );
  const maxAttempts = cfg.max_attempts;
  const backoffSeconds = cfg.backoff_seconds;
  let firstError: string | null = null;
  let lastError: string | null = null;
  const startedAt = Date.now() / 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    console.log(`[RETRY] Attempt ${attempt}/${maxAttempts} for test: ${testName}`);
    retryRecorder.attachText(`retry_attempt_${attempt}`, `Attempt ${attempt}/${maxAttempts}`);
    const result = await runSingleTest(test, config, {
      semaphore: opts.semaphore ?? null,
      allure_enabled: opts.allure_enabled,
      results_dir: opts.results_dir,
      dump_context: opts.dump_context,
    });
    if (result.status === "PASS") {
      result.attempt_count = attempt;
      result.first_error = firstError;
      result.last_error = lastError;
      console.log(`[TEST PASS] ${testName} (attempt ${attempt})`);
      return result;
    }

    const err = String(result.error ?? "");
    if (firstError === null) firstError = err;
    lastError = err;

    if (!isRetryableError(err)) {
      console.log(`[NON-RETRYABLE ERROR] ${err}`);
      retryRecorder.attachText(`retry_decision_${attempt}`, "NON-RETRYABLE");
      result.attempt_count = attempt;
      result.first_error = firstError;
      result.last_error = lastError;
      result.started_at = startedAt;
      result.ended_at = Date.now() / 1000;
      return result;
    }
    console.log(`[RETRYABLE ERROR] ${err}`);
    retryRecorder.attachText(`retry_decision_${attempt}`, "RETRYABLE");
    if (attempt >= maxAttempts) {
      console.log(`[TEST FAILED AFTER RETRIES] ${testName}`);
      result.attempt_count = attempt;
      result.first_error = firstError;
      result.last_error = lastError;
      result.started_at = startedAt;
      result.ended_at = Date.now() / 1000;
      return result;
    }
    console.log(`[RETRYING] ${testName} due to ${err}`);
    if (backoffSeconds > 0) await sleep(backoffSeconds * attempt * 1000);
  }
  return {
    name: testName,
    status: "FAIL",
    error: lastError ?? "Unknown retry failure",
    attempt_count: maxAttempts,
    first_error: firstError,
    last_error: lastError,
    started_at: startedAt,
    ended_at: Date.now() / 1000,
  };
}

export interface ExecuteSuiteOpts {
  dump_context?: boolean;
  fail_fast?: boolean;
  allure_enabled?: boolean;
  allure_results_dir?: string;
}

export async function executeSuite(
  metadata: any,
  opts: ExecuteSuiteOpts = {},
): Promise<SuiteSummary> {
  const suiteName = String(metadata?.suite ?? "unnamed-suite");
  const tests = metadata?.tests;
  if (!Array.isArray(tests) || tests.length === 0) {
    throw new Error("Invalid suite metadata: tests must be a non-empty list");
  }

  const suiteParallel = !!metadata.parallel;
  const suiteMaxWorkers = Math.max(Number.isInteger(metadata.max_workers) ? metadata.max_workers : 1, 1);
  const allureCfg =
    metadata.allure && typeof metadata.allure === "object" ? metadata.allure : {};
  const suiteAllureEnabled = !!(allureCfg.enabled ?? opts.allure_enabled);
  const suiteResultsDir = String(allureCfg.results_dir ?? opts.allure_results_dir ?? "allure-results");
  const suiteRetryCfg = normalizeRetryConfig(metadata.retry);

  console.log(
    `[SUITE START] ${suiteName} parallel=${suiteParallel} max_workers=${suiteMaxWorkers}`,
  );

  const results: TestResult[] = [];
  const config = (metadata.config ?? {}) as Record<string, any>;

  if (suiteParallel) {
    const semaphore = new Semaphore(suiteMaxWorkers);
    const promises = tests.map((test: any) => {
      if (test === null || typeof test !== "object" || Array.isArray(test)) {
        throw new Error("Invalid suite metadata: each test must be an object");
      }
      return executeWithRetry(test, config, {
        retry_config: suiteRetryCfg,
        semaphore,
        allure_enabled: suiteAllureEnabled,
        results_dir: suiteResultsDir,
        dump_context: opts.dump_context,
      });
    });
    const gathered = await Promise.all(promises);
    results.push(...gathered);
  } else {
    for (const test of tests) {
      if (test === null || typeof test !== "object" || Array.isArray(test)) {
        throw new Error("Invalid suite metadata: each test must be an object");
      }
      const result = await executeWithRetry(test, config, {
        retry_config: suiteRetryCfg,
        allure_enabled: suiteAllureEnabled,
        results_dir: suiteResultsDir,
        dump_context: opts.dump_context,
      });
      results.push(result);
      if (opts.fail_fast && result.status === "FAIL") break;
    }
  }

  const failures: SuiteFailureSummary[] = results
    .filter((r) => r.status === "FAIL")
    .map((r) => ({
      test: r.name,
      error: String(r.error),
      attempt_count: r.attempt_count,
      first_error: r.first_error,
      last_error: r.last_error,
    }));
  const total = results.length;
  const failed = failures.length;
  const passed = total - failed;
  console.log(`[SUITE COMPLETE] passed=${passed} failed=${failed} total=${total}`);
  return { suite: suiteName, total, passed, failed, failures };
}

export class Semaphore {
  private permits: number;
  private waiters: Array<() => void> = [];

  constructor(permits: number) {
    this.permits = Math.max(1, permits);
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.permits > 0) {
      this.permits -= 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  private release(): void {
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter();
      return;
    }
    this.permits += 1;
  }
}
