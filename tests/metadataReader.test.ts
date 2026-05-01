import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadMetadata } from "../src/core/metadataReader.js";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

describe("metadata reader", () => {
  it("rejects negative test fixture", () => {
    const p = path.join(ROOT, "input", "energy_siccode_bmq_neg1.json");
    expect(() => loadMetadata(p)).toThrow();
  });

  it("loads positive fixture", () => {
    const p = path.join(ROOT, "input", "energy_siccode_bmq.json");
    const md = loadMetadata(p);
    expect(md.workflow).toBe("Energy_SIC_Code_No_BMQ");
    expect(Array.isArray(md.steps)).toBe(true);
  });
});
