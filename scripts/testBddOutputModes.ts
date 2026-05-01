import * as assert from "node:assert/strict";
import { generateMetadataJson, generateSuiteMetadataJson } from "../src/bdd/bddToMetadata.js";
import { validateMetadata } from "../src/core/metadataReader.js";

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

function main(): void {
  const parsed = parsedLike();

  const singleOne = generateMetadataJson({
    feature_name: parsed.feature,
    background_steps: parsed.background_steps,
    scenario: parsed.scenarios[0],
    total_scenarios: parsed.scenarios.length,
    compare_fields: null,
  });
  validateMetadata(singleOne);
  assert.ok("workflow" in singleOne && "steps" in singleOne);

  const suite = generateSuiteMetadataJson({
    feature_name: parsed.feature,
    background_steps: parsed.background_steps,
    scenarios: parsed.scenarios,
    compare_fields: null,
  });
  validateMetadata(suite);
  assert.ok("suite" in suite && "tests" in suite && (suite.tests as unknown[]).length === 2);
  console.log("BDD OUTPUT MODES TESTS OK");
}

try {
  main();
} catch (e: any) {
  console.error(e?.message ?? e);
  process.exitCode = 1;
}
