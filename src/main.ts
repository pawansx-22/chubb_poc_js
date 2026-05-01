import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSettings } from "./config/settings.js";
import { loadMetadata } from "./core/metadataReader.js";
import { executeSuite, executeWorkflow } from "./core/executor.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

async function runWorkflow(): Promise<void> {
  const settings = loadSettings(ROOT);
  process.env.METADATA_API_BASE = settings.api_base;

  const metadata = loadMetadata(settings.workflow_path, {
    allow_placeholders: settings.allow_placeholders,
  });

  if (Array.isArray(metadata.tests)) {
    const summary = await executeSuite(metadata, {
      dump_context: settings.dump_context,
      fail_fast: settings.suite_fail_fast,
      allure_enabled: settings.allure_enabled,
      allure_results_dir: settings.allure_results_dir,
    });
    if (summary.failed > 0) {
      throw new Error(`Suite completed with failures: ${summary.failed}/${summary.total}`);
    }
    return;
  }
  await executeWorkflow(metadata, { dump_context: settings.dump_context });
}

async function main(): Promise<void> {
  try {
    await runWorkflow();
  } catch (e: any) {
    console.error(`[ERROR] ${e?.message ?? e}`);
    process.exitCode = 1;
  }
}

main();
