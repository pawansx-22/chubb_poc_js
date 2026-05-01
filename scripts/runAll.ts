import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const SCRIPTS_DIR = path.dirname(__filename);

const order = [
  "testContext.ts",
  "testActionLayer.ts",
  "testExecution.ts",
  "testMetadataReader.ts",
  "testSuiteExecution.ts",
  "testSuiteFailFastAndValidation.ts",
  "testRetryBehavior.ts",
  "testParallelWorkersAllure.ts",
  "testBddOutputModes.ts",
];

let failed = 0;
for (const file of order) {
  const full = path.join(SCRIPTS_DIR, file);
  console.log(`\n=== Running ${file} ===`);
  const result = spawnSync("npx", ["tsx", full], { stdio: "inherit", shell: true });
  if (result.status !== 0) {
    failed += 1;
    console.error(`FAILED: ${file}`);
  }
}

if (failed > 0) {
  console.error(`\n${failed} script(s) failed`);
  process.exit(1);
}
console.log("\nALL SCRIPTS OK");
