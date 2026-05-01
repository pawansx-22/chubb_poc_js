import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { validateMetadata } from "../core/metadataReader.js";
import {
  STAGES_UI_INTAKE,
  STAGES_VALIDATE_KAFKA,
  STAGES_VALIDATE_KAFKA_JSON,
  STAGE_TIMEOUTS_MS,
  STAGE_TO_GOLDEN_FILE,
  mailboxFor,
} from "../core/workflowRules.js";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = path.resolve(path.dirname(__filename), "..", "..");

const CONTROLLED_STEP_MAPPING: Record<string, string> = {
  "email is sent": "sendEmail",
  "submission id is generated": "getSubmissionId",
  "Kafka stage": "validateKafka",
  "Kafka JSON stage": "validateKafkaJson",
  "UI operation": "uiIntake",
};

const CONFIG_TEMPLATE = {
  region: "NA",
  lob: "RC",
  goldDataPath: "./resources/testData/emails/BMQ",
  documentId: "energy_siccode",
  configFile: "./resources/testData/emails/BMQ/config.json",
  prodCode: "8901",
  country: "US",
  lobCode: "30",
  compareFields: [
    "Policy Type",
    "SIC Code",
    "Triage Color",
    "Customer Group",
    "System",
    "Status",
    "Decline Reason\\(optional\\)",
    "Product",
    "Service Branch",
  ] as string[],
};

export interface ParsedFeature {
  feature: string;
  background_steps: string[];
  compare_fields: string[] | null;
  scenarios: { name: string; steps: string[] }[];
}

export function parseFeatureFile(featurePath: string): ParsedFeature {
  if (!fs.existsSync(featurePath)) {
    throw new Error(`Feature file not found: ${featurePath}`);
  }

  let featureName: string | null = null;
  const backgroundSteps: string[] = [];
  const compareFields: string[] = [];
  let collectingCompareTable = false;
  const scenarios: { name: string; steps: string[] }[] = [];
  let currentSection: string | null = null;
  let currentScenario: { name: string; steps: string[] } | null = null;

  const compareHeaderRe = /^(Given|When|Then|And)\s+compare fields are:?\s*$/i;
  const tableRowRe = /^\|\s*(.+?)\s*\|$/;
  const stepRe = /^(Given|When|Then|And)\s+(.+)$/;

  const lines = fs.readFileSync(featurePath, "utf-8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    if (line.startsWith("Feature:")) {
      featureName = line.split(":").slice(1).join(":").trim();
      currentSection = "feature";
      continue;
    }

    if (line.startsWith("Background:")) {
      currentSection = "background";
      continue;
    }

    if (line.startsWith("Scenario:")) {
      collectingCompareTable = false;
      const scenarioName = line.split(":").slice(1).join(":").trim();
      currentScenario = { name: scenarioName, steps: [] };
      scenarios.push(currentScenario);
      currentSection = "scenario";
      continue;
    }

    if (currentSection === "background") {
      if (collectingCompareTable) {
        const tableMatch = line.match(tableRowRe);
        if (tableMatch) {
          const cell = tableMatch[1].trim();
          if (cell) compareFields.push(cell);
          continue;
        }
        collectingCompareTable = false;
      }

      if (compareHeaderRe.test(line)) {
        collectingCompareTable = true;
        continue;
      }

      const stepMatch = line.match(stepRe);
      if (stepMatch) {
        backgroundSteps.push(stepMatch[2].trim());
        continue;
      }

      throw new Error(`Unsupported Gherkin line in Background: ${line}`);
    }

    const stepMatch = line.match(stepRe);
    if (stepMatch) {
      const stepText = stepMatch[2].trim();
      if (currentSection === "scenario" && currentScenario !== null) {
        currentScenario.steps.push(stepText);
      } else {
        throw new Error(`Step found outside Background/Scenario: ${line}`);
      }
      continue;
    }

    throw new Error(`Unsupported Gherkin line: ${line}`);
  }

  if (!featureName) throw new Error("Feature name is missing in .feature file");
  if (scenarios.length === 0) throw new Error("At least one Scenario is required");

  return {
    feature: featureName,
    background_steps: backgroundSteps,
    compare_fields: compareFields.length ? compareFields : null,
    scenarios,
  };
}

export function mapStepToAction(stepText: string): { action: string; payload: Record<string, any> } {
  let m = stepText.match(/^email is sent with file\s+"([^"]+)"$/);
  if (m) return { action: CONTROLLED_STEP_MAPPING["email is sent"], payload: { file: m[1] } };

  if (stepText === "submission id is generated") {
    return { action: CONTROLLED_STEP_MAPPING["submission id is generated"], payload: {} };
  }

  m = stepText.match(/^Kafka stage\s+"?(\d+)"?\s+should be validated$/);
  if (m) return { action: CONTROLLED_STEP_MAPPING["Kafka stage"], payload: { stage: m[1] } };

  m = stepText.match(/^Kafka JSON stage\s+"?(\d+)"?\s+should be validated$/);
  if (m) return { action: CONTROLLED_STEP_MAPPING["Kafka JSON stage"], payload: { stage: m[1] } };

  m = stepText.match(/^UI operation\s+"([^"]+)"(?:\s+at stage\s+"?(\d+)"?)?(?:\s+is performed)?$/);
  if (m) {
    const operation = m[1];
    let stage = m[2];
    if (!stage) stage = operation === "submitForReview" ? "2200" : "1700";
    return { action: CONTROLLED_STEP_MAPPING["UI operation"], payload: { operation, stage } };
  }

  throw new Error(`Unknown step (no controlled mapping): ${stepText}`);
}

export function buildConfig(
  backgroundSteps: string[],
  compareFieldsOverride?: string[] | null,
): Record<string, any> {
  const config: Record<string, any> = { ...CONFIG_TEMPLATE, compareFields: [...CONFIG_TEMPLATE.compareFields] };
  const kvPattern = /^(.+?)\s+is\s+(.+)$/;
  const keyAliasMap: Record<string, string> = {
    region: "region",
    lob: "lob",
    golddatapath: "goldDataPath",
    "test data path": "goldDataPath",
    documentid: "documentId",
    "document id": "documentId",
    configfile: "configFile",
    "config file": "configFile",
    prodcode: "prodCode",
    "product code": "prodCode",
    country: "country",
    lobcode: "lobCode",
    "lob code": "lobCode",
  };

  for (const step of backgroundSteps) {
    const match = step.match(kvPattern);
    if (!match) throw new Error(`Unsupported background step format: ${step}`);
    const rawKey = match[1].trim().replace(/\s+/g, " ").toLowerCase();
    const rawValue = match[2].trim().replace(/^['"]|['"]$/g, "");
    if (!(rawKey in keyAliasMap)) {
      throw new Error(`Unsupported background config key: '${rawKey}'`);
    }
    config[keyAliasMap[rawKey]] = rawValue;
  }

  if (compareFieldsOverride && compareFieldsOverride.length) {
    config.compareFields = [...compareFieldsOverride];
  }

  const region = String(config.region).trim();
  const lob = String(config.lob).trim();
  if (!mailboxFor(region, lob)) {
    throw new Error(`No controlled mailbox mapping for region/lob: ${region}/${lob}`);
  }
  return config;
}

export function buildSteps(
  scenarioSteps: string[],
  config: Record<string, any>,
): Record<string, any>[] {
  const builtSteps: Record<string, any>[] = [];
  const mailbox = mailboxFor(String(config.region), String(config.lob));

  for (const stepText of scenarioSteps) {
    const { action, payload } = mapStepToAction(stepText);

    if (action === "sendEmail") {
      builtSteps.push({
        action: "sendEmail",
        input: { file: payload.file, lob: String(config.lob), mailbox },
        output: "emailSubject",
      });
    } else if (action === "getSubmissionId") {
      builtSteps.push({ action: "getSubmissionId", input: {}, output: "submissionId" });
    } else if (action === "validateKafka") {
      const stage = String(payload.stage);
      if (!STAGES_VALIDATE_KAFKA.has(stage)) {
        throw new Error(
          `Invalid Kafka stage for validateKafka: ${stage}. Allowed: ${[...STAGES_VALIDATE_KAFKA].sort().map((s) => `'${s}'`).join(", ")}`,
        );
      }
      builtSteps.push({
        action: "validateKafka",
        stage,
        input: { stage, timeoutMs: STAGE_TIMEOUTS_MS[stage] },
        output: `kafkaMsg_${stage}`,
      });
    } else if (action === "validateKafkaJson") {
      const stage = String(payload.stage);
      if (!STAGES_VALIDATE_KAFKA_JSON.has(stage)) {
        throw new Error(
          `Invalid Kafka JSON stage for validateKafkaJson: ${stage}. Allowed: ${[...STAGES_VALIDATE_KAFKA_JSON].sort().map((s) => `'${s}'`).join(", ")}`,
        );
      }
      builtSteps.push({
        action: "validateKafkaJson",
        stage,
        input: { stage, timeoutMs: STAGE_TIMEOUTS_MS[stage], goldenFile: STAGE_TO_GOLDEN_FILE[stage] },
        output: `kafkaMsg_${stage}`,
      });
    } else if (action === "uiIntake") {
      const stage = String(payload.stage);
      if (!STAGES_UI_INTAKE.has(stage)) {
        throw new Error(
          `Invalid stage for uiIntake: ${stage}. Allowed: ${[...STAGES_UI_INTAKE].sort().map((s) => `'${s}'`).join(", ")}`,
        );
      }
      builtSteps.push({
        action: "uiIntake",
        stage,
        input: { operation: String(payload.operation) },
      });
    } else {
      throw new Error(`Unhandled action from controlled mapping: ${action}`);
    }
  }

  validateRequiredStepsAndOrder(builtSteps);
  return builtSteps;
}

function validateRequiredStepsAndOrder(steps: Record<string, any>[]): void {
  const actions = steps.map((s) => s.action);
  if (!actions.includes("sendEmail")) throw new Error("Missing required step: sendEmail");
  if (!actions.includes("getSubmissionId")) throw new Error("Missing required step: getSubmissionId");
  if (steps.length < 2) throw new Error("Invalid sequence: at least two steps required");
  if (steps[0].action !== "sendEmail") {
    throw new Error("Invalid sequence: sendEmail must be the first step");
  }
  if (steps[1].action !== "getSubmissionId") {
    throw new Error("Invalid sequence: getSubmissionId must be the second step");
  }
}

function slugify(value: string): string {
  return value.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export interface GenerateSingleArgs {
  feature_name: string;
  background_steps: string[];
  scenario: { name: string; steps: string[] };
  total_scenarios: number;
  compare_fields?: string[] | null;
}

export function generateMetadataJson(args: GenerateSingleArgs): Record<string, any> {
  const config = buildConfig(args.background_steps, args.compare_fields ?? null);
  const steps = buildSteps(args.scenario.steps, config);

  const featureSlug = slugify(String(args.feature_name));
  if (!featureSlug) throw new Error("Could not derive workflow name from Feature");

  const scenarioSlug = slugify(String(args.scenario.name ?? ""));
  let workflowName: string;
  if (args.total_scenarios > 1) {
    if (!scenarioSlug) throw new Error("Could not derive workflow name from Scenario");
    workflowName = `${featureSlug}_${scenarioSlug}`;
  } else {
    workflowName = featureSlug;
  }

  return {
    workflow: workflowName,
    executionMode: "full",
    config,
    steps,
  };
}

export interface GenerateSuiteArgs {
  feature_name: string;
  background_steps: string[];
  scenarios: { name: string; steps: string[] }[];
  compare_fields?: string[] | null;
}

export function generateSuiteMetadataJson(args: GenerateSuiteArgs): Record<string, any> {
  const suiteName = slugify(String(args.feature_name));
  if (!suiteName) throw new Error("Could not derive suite name from Feature");
  const config = buildConfig(args.background_steps, args.compare_fields ?? null);
  const tests: { name: string; steps: Record<string, any>[] }[] = [];
  for (const scenario of args.scenarios) {
    const testName = String(scenario.name ?? "").trim();
    if (!testName) throw new Error("Scenario name must not be empty for suite output");
    tests.push({ name: testName, steps: buildSteps(scenario.steps, config) });
  }
  return {
    suite: suiteName,
    executionMode: "full",
    config,
    tests,
  };
}

function resolveOutputPaths(
  outputArg: string | undefined,
  projectRoot: string,
  scenarios: { name: string }[],
): string[] {
  const scenarioCount = scenarios.length;

  if (outputArg === undefined) {
    const defaultDir = path.join(projectRoot, "metadata");
    if (scenarioCount === 1) return [path.resolve(path.join(defaultDir, "generated_workflow.json"))];
    return scenarios.map((s, i) =>
      path.resolve(path.join(defaultDir, `generated_workflow_${i + 1}_${slugify(s.name)}.json`)),
    );
  }

  const outputPath = outputArg;
  if (scenarioCount === 1) return [path.resolve(outputPath)];

  if (path.extname(outputPath).toLowerCase() === ".json") {
    const baseDir = path.resolve(path.dirname(outputPath));
    const baseStem = path.basename(outputPath, path.extname(outputPath));
    return scenarios.map((s, i) =>
      path.resolve(path.join(baseDir, `${baseStem}_${i + 1}_${slugify(s.name)}.json`)),
    );
  }

  const outputDir = path.resolve(outputPath);
  return scenarios.map((s, i) =>
    path.resolve(path.join(outputDir, `generated_workflow_${i + 1}_${slugify(s.name)}.json`)),
  );
}

interface CliArgs {
  feature_file: string;
  output?: string;
  output_mode: "single" | "suite";
}

function parseArgs(argv: string[]): CliArgs {
  let featureFile: string | undefined;
  let output: string | undefined;
  let outputMode: "single" | "suite" = "single";

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--output") {
      output = argv[++i];
    } else if (a.startsWith("--output=")) {
      output = a.slice("--output=".length);
    } else if (a === "--output-mode") {
      outputMode = argv[++i] as "single" | "suite";
    } else if (a.startsWith("--output-mode=")) {
      outputMode = a.slice("--output-mode=".length) as "single" | "suite";
    } else if (a === "-h" || a === "--help") {
      printHelp();
      process.exit(0);
    } else if (!featureFile) {
      featureFile = a;
    } else {
      throw new Error(`Unexpected argument: ${a}`);
    }
  }

  if (!featureFile) {
    printHelp();
    throw new Error("feature_file argument is required");
  }
  if (outputMode !== "single" && outputMode !== "suite") {
    throw new Error("--output-mode must be 'single' or 'suite'");
  }

  return { feature_file: featureFile, output, output_mode: outputMode };
}

function printHelp(): void {
  console.log(
    "Usage: bdd <feature_file> [--output <path>] [--output-mode single|suite]\n" +
      "Convert BDD (Gherkin) feature file into orchestration metadata JSON.",
  );
}

function main(): void {
  try {
    const args = parseArgs(process.argv.slice(2));
    const featureFile = path.resolve(args.feature_file);
    const projectRoot = PROJECT_ROOT;

    const parsed = parseFeatureFile(featureFile);
    const scenarios = parsed.scenarios;

    if (args.output_mode === "suite") {
      const outputFile = args.output
        ? path.resolve(args.output)
        : path.resolve(path.join(projectRoot, "metadata", "generated_suite.json"));
      const suiteMetadata = generateSuiteMetadataJson({
        feature_name: parsed.feature,
        background_steps: parsed.background_steps,
        scenarios,
        compare_fields: parsed.compare_fields,
      });
      validateMetadata(suiteMetadata);
      fs.mkdirSync(path.dirname(outputFile), { recursive: true });
      fs.writeFileSync(outputFile, JSON.stringify(suiteMetadata, null, 4), "utf-8");
    } else {
      const outputPaths = resolveOutputPaths(args.output, projectRoot, scenarios);
      if (outputPaths.length !== scenarios.length) {
        throw new Error("Internal error: output path count does not match scenarios");
      }

      scenarios.forEach((scenario, i) => {
        const metadata = generateMetadataJson({
          feature_name: parsed.feature,
          background_steps: parsed.background_steps,
          scenario,
          total_scenarios: scenarios.length,
          compare_fields: parsed.compare_fields,
        });
        validateMetadata(metadata);
        const outputFile = outputPaths[i];
        fs.mkdirSync(path.dirname(outputFile), { recursive: true });
        fs.writeFileSync(outputFile, JSON.stringify(metadata, null, 4), "utf-8");
      });
    }

    console.log("[BDD PARSED]");
    console.log("[JSON GENERATED]");
  } catch (exc: any) {
    console.error(`[ERROR] ${exc?.message ?? exc}`);
    process.exitCode = 1;
  }
}

const isMainModule = (() => {
  try {
    return import.meta.url === `file://${process.argv[1]}` ||
      fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();

if (isMainModule) {
  main();
}
