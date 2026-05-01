import * as path from "node:path";

function asBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

export interface Settings {
  api_port: string;
  api_base: string;
  input_dir: string;
  workflow_path: string;
  dump_context: boolean;
  allow_placeholders: boolean;
  fallback_submission_id: string | undefined;
  suite_fail_fast: boolean;
  allure_enabled: boolean;
  allure_results_dir: string;
}

export function loadSettings(root: string): Settings {
  const env = process.env;

  const api_port = (env.METADATA_API_PORT ?? "8010").trim();
  let api_base = (env.METADATA_API_BASE ?? "").trim();
  if (!api_base) api_base = `http://127.0.0.1:${api_port}`;
  api_base = api_base.replace(/\/+$/, "");

  const input_dir = path.resolve(env.METADATA_INPUT_DIR ?? path.join(root, "input"));
  const workflow_raw = (env.METADATA_WORKFLOW ?? "energy_siccode_bmq.json").trim();
  const workflow_path = path.isAbsolute(workflow_raw)
    ? path.resolve(workflow_raw)
    : path.resolve(input_dir, workflow_raw);

  const allure_results_dir =
    (env.METADATA_ALLURE_RESULTS_DIR ?? "allure-results").trim() || "allure-results";

  return {
    api_port,
    api_base,
    input_dir,
    workflow_path,
    dump_context: asBool(env.METADATA_DUMP_CONTEXT, true),
    allow_placeholders: asBool(env.METADATA_ALLOW_PLACEHOLDERS, false),
    fallback_submission_id: env.METADATA_FALLBACK_SUBMISSION_ID,
    suite_fail_fast: asBool(env.METADATA_SUITE_FAIL_FAST, false),
    allure_enabled: asBool(env.METADATA_ALLURE_ENABLED, false),
    allure_results_dir,
  };
}
