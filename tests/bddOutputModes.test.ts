import { describe, expect, it } from "vitest";
import { generateMetadataJson, generateSuiteMetadataJson, parseFeatureFile } from "../src/bdd/bddToMetadata.js";
import { validateMetadata } from "../src/core/metadataReader.js";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");

const parsedLike = () => ({
  feature: "Energy",
  background_steps: [
    'region is "NA"',
    'LOB is "RC"',
    'product code is "8901"',
    'country is "US"',
    'LOB code is "30"',
  ],
  scenarios: [
    {
      name: "Test 1",
      steps: [
        'email is sent with file "energy.pdf"',
        "submission id is generated",
        'Kafka stage "100" should be validated',
      ],
    },
    {
      name: "Test 2",
      steps: [
        'email is sent with file "energy2.pdf"',
        "submission id is generated",
        'Kafka stage "500" should be validated',
      ],
    },
  ],
});

describe("BDD output modes", () => {
  it("single mode generates valid workflow metadata", () => {
    const parsed = parsedLike();
    const single = generateMetadataJson({
      feature_name: parsed.feature,
      background_steps: parsed.background_steps,
      scenario: parsed.scenarios[0],
      total_scenarios: parsed.scenarios.length,
      compare_fields: null,
    });
    validateMetadata(single);
    expect(single.workflow).toBeTruthy();
    expect(Array.isArray(single.steps)).toBe(true);
  });

  it("suite mode generates valid suite metadata", () => {
    const parsed = parsedLike();
    const suite = generateSuiteMetadataJson({
      feature_name: parsed.feature,
      background_steps: parsed.background_steps,
      scenarios: parsed.scenarios,
      compare_fields: null,
    });
    validateMetadata(suite);
    expect(suite.suite).toBeTruthy();
    expect(Array.isArray(suite.tests)).toBe(true);
    expect(suite.tests.length).toBe(2);
  });

  it("parses feature file from disk", () => {
    const featurePath = path.join(ROOT, "bdd_features", "test.feature.txt");
    const parsed = parseFeatureFile(featurePath);
    expect(parsed.feature).toContain("Energy SIC Code Processing");
    expect(parsed.scenarios.length).toBeGreaterThan(0);
  });
});
