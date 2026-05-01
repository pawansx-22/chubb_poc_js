export const CONFIG_KEYS: ReadonlySet<string> = new Set([
  "region",
  "lob",
  "goldDataPath",
  "documentId",
  "configFile",
  "prodCode",
  "country",
  "lobCode",
  "compareFields",
]);

export const STEP_REFERENCE_KEYS: ReadonlySet<string> = new Set([
  "_overview",
  "available_actions",
  "mailbox_options",
  "uiIntake_operations",
  "stage_timeouts",
  "complexity_tiers",
]);

export const TEMPLATE_ACTIONS: ReadonlySet<string> = new Set([
  "sendEmail",
  "getSubmissionId",
  "validateKafka",
  "validateKafkaJson",
  "uiIntake",
]);

export const MAILBOX_KEYS: ReadonlySet<string> = new Set([
  "NA_INGESTION_RC",
  "NA_INGESTION_LMM_CONSTRUCTION",
  "NA_INGESTION_RC_CISA",
]);

export const UI_INTAKE_OPERATIONS: ReadonlySet<string> = new Set([
  "openSDW",
  "searchSubmission",
  "assignReviewer",
  "loadGoldenData",
  "selectAllFields",
  "validateInsuredAndProducer",
  "validateProcessingTab",
  "validatePoliciesTab",
  "validateUwUa",
  "fillReviewerDetails",
  "submitForReview",
]);

export const STAGES_VALIDATE_KAFKA: ReadonlySet<string> = new Set(["100", "500", "800"]);
export const STAGES_VALIDATE_KAFKA_JSON: ReadonlySet<string> = new Set(["1200", "1700", "2200"]);
export const STAGES_UI_INTAKE: ReadonlySet<string> = new Set(["1700", "2200"]);

export const STAGE_TO_GOLDEN_FILE: Readonly<Record<string, string>> = {
  "1200": "1200.json",
  "1700": "1700.json",
  "2200": "2200.json",
};

export const STAGE_TIMEOUTS_MS: Readonly<Record<string, number>> = {
  "100": 300000,
  "500": 300000,
  "800": 300000,
  "1200": 300000,
  "1700": 900000,
  "2200": 900000,
};

export const MAILBOX_BY_REGION_LOB: Readonly<Record<string, string>> = {
  "NA|RC": "NA_INGESTION_RC",
  "NA|LMM_CONSTRUCTION": "NA_INGESTION_LMM_CONSTRUCTION",
  "NA|RC_CISA": "NA_INGESTION_RC_CISA",
};

export function mailboxFor(region: string, lob: string): string | undefined {
  return MAILBOX_BY_REGION_LOB[`${region}|${lob}`];
}

export const EXECUTION_MODES: ReadonlySet<string> = new Set(["full", "stage-only"]);
