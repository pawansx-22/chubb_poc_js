import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMetadata } from "../src/core/metadataReader.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

function main(): void {
  const filePath = path.join(ROOT, "input", "energy_siccode_bmq_neg1.json");
  let metadata: unknown;
  try {
    metadata = loadMetadata(filePath);
  } catch (exc: any) {
    console.log("EXPECTED VALIDATION ERROR:", exc?.message ?? exc);
    return;
  }
  console.log(JSON.stringify(metadata, null, 2));
  throw new Error("expected validation to fail for negative test input");
}

try {
  main();
} catch (e: any) {
  console.error(e?.message ?? e);
  process.exitCode = 1;
}
