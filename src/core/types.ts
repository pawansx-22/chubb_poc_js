export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export type StepAction =
  | "sendEmail"
  | "getSubmissionId"
  | "validateKafka"
  | "validateKafkaJson"
  | "uiIntake";

export interface WorkflowStep {
  action: string;
  stage?: string;
  input?: Record<string, any> | null;
  output?: string;
  id?: number;
  [k: string]: any;
}

export interface WorkflowConfig {
  region: string;
  lob: string;
  goldDataPath: string;
  documentId: string;
  configFile: string;
  prodCode: string;
  country: string;
  lobCode: string;
  compareFields: string[];
  [k: string]: any;
}

export interface SingleWorkflowMetadata {
  workflow: string;
  executionMode: "full" | "stage-only" | string;
  config: WorkflowConfig;
  steps: WorkflowStep[];
  _schema_version?: string;
  _description?: string;
  _config_notes?: Record<string, string>;
  _step_reference?: Record<string, any>;
  [k: string]: any;
}

export interface SuiteTest {
  name: string;
  steps: WorkflowStep[];
  [k: string]: any;
}

export interface RetryConfigInput {
  enabled?: boolean;
  max_attempts?: number;
  backoff_seconds?: number;
}

export interface NormalizedRetryConfig {
  enabled: boolean;
  max_attempts: number;
  backoff_seconds: number;
}

export interface SuiteMetadata {
  suite: string;
  config: WorkflowConfig;
  tests: SuiteTest[];
  executionMode?: string;
  parallel?: boolean;
  max_workers?: number;
  allure?: { enabled?: boolean; results_dir?: string };
  retry?: RetryConfigInput;
  [k: string]: any;
}

export type Metadata = SingleWorkflowMetadata | SuiteMetadata;

export interface TestResult {
  name: string;
  status: "PASS" | "FAIL";
  error: string | null;
  started_at: number;
  ended_at: number;
  attempt_count?: number;
  first_error?: string | null;
  last_error?: string | null;
}

export interface SuiteFailureSummary {
  test: string;
  error: string;
  attempt_count?: number;
  first_error?: string | null;
  last_error?: string | null;
}

export interface SuiteSummary {
  suite: string;
  total: number;
  passed: number;
  failed: number;
  failures: SuiteFailureSummary[];
}
