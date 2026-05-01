# Metadata Orchestrator (TypeScript)

TypeScript port of the metadata-driven workflow orchestrator. Behavior parity with the Python reference (`chubb_poc/`):

- Single workflow execution and suite execution
- Sequential + parallel suite modes (test-level only)
- Test-level retry with retryable error classification
- Isolated `Context` per test and per retry attempt
- Action layer: `sendEmail`, `getSubmissionId`, `validateKafka`, `validateKafkaJson`, `uiIntake`
- Strict metadata validation
- Optional Allure-style filesystem artifacts
- BDD `.feature` -> metadata JSON conversion (single/suite output modes)

## Quick start

```bash
npm install
npm run server          # local ingest stub on http://127.0.0.1:8010
npm start               # runs the workflow at input/energy_siccode_bmq.json
npm test                # vitest parity suite
```

## Configuration

Copy `.env.example` and tweak as needed. Supported variables:

| Var | Default | Notes |
| --- | --- | --- |
| `METADATA_API_BASE` | `http://127.0.0.1:8010` | |
| `METADATA_API_HOST` | `127.0.0.1` | dev server |
| `METADATA_API_PORT` | `8010` | dev server |
| `METADATA_INPUT_DIR` | `./input` | |
| `METADATA_WORKFLOW` | `energy_siccode_bmq.json` | filename or absolute path |
| `METADATA_DUMP_CONTEXT` | `true` | |
| `METADATA_ALLOW_PLACEHOLDERS` | `false` | |
| `METADATA_FALLBACK_SUBMISSION_ID` | (unset) | used if neither context nor input has one |
| `METADATA_SUITE_FAIL_FAST` | `false` | |
| `METADATA_ALLURE_ENABLED` | `false` | |
| `METADATA_ALLURE_RESULTS_DIR` | `allure-results` | |

## Layout

```
src/
  config/settings.ts
  core/
    context.ts
    executor.ts
    metadataReader.ts
    types.ts
    workflowRules.ts
  actions/
    actions.ts
    mockUtility.ts
  reporting/allureRecorder.ts
  bdd/bddToMetadata.ts
  localIngestServer.ts
  main.ts
input/
bdd_features/
tests/
```

## NPM scripts

| Script | Purpose |
| --- | --- |
| `npm run build` | Type-check and compile to `dist/` |
| `npm start` | Run a single workflow / suite from `METADATA_WORKFLOW` |
| `npm run server` | Start the local ingest/events stub |
| `npm run bdd -- <feature> [--output ...] [--output-mode single|suite]` | Convert Gherkin to metadata JSON |
| `npm test` | Run parity tests (vitest) |
| `npm run scripts:all` | Run all standalone parity scripts in `scripts/` |
| `npm run scripts:context` etc. | Run an individual standalone parity script |

## Standalone parity scripts

`scripts/` mirrors each Python `test_*.py` one-to-one as a runnable TS file (using `tsx`). They use the same hooks-based patching as the vitest tests but print the same `... OK` lines as the Python originals.

| Python | Standalone TS |
| --- | --- |
| `test_context.py` | `scripts/testContext.ts` |
| `test_action_layer.py` | `scripts/testActionLayer.ts` |
| `test_execution.py` | `scripts/testExecution.ts` |
| `test_metadata_reader.py` | `scripts/testMetadataReader.ts` |
| `test_suite_execution.py` | `scripts/testSuiteExecution.ts` |
| `test_suite_fail_fast_and_validation.py` | `scripts/testSuiteFailFastAndValidation.ts` |
| `test_retry_behavior.py` | `scripts/testRetryBehavior.ts` |
| `test_parallel_workers_allure.py` | `scripts/testParallelWorkersAllure.ts` |
| `BDD_TO_METADATA_Conversion/test_bdd_output_modes.py` | `scripts/testBddOutputModes.ts` |

## Migration map (Python -> TypeScript)

| Python | TypeScript |
| --- | --- |
| `src/context.py` | `src/core/context.ts` |
| `src/workflow_rules.py` | `src/core/workflowRules.ts` |
| `src/metadata_reader.py` | `src/core/metadataReader.ts` |
| `src/executor.py` | `src/core/executor.ts` (+ `reporting/allureRecorder.ts`) |
| `src/actions.py` | `src/actions/actions.ts` |
| `src/settings.py` | `src/config/settings.ts` |
| `src/main.py` | `src/main.ts` |
| `mock_utility.py` | `src/actions/mockUtility.ts` |
| `local_ingest_server.py` | `src/localIngestServer.ts` |
| `BDD_TO_METADATA_Conversion/bdd_to_metadata.py` | `src/bdd/bddToMetadata.ts` |
| `test_*.py` | `tests/*.test.ts` |

## Notes / known differences

- Tests use `vitest` and rely on swappable `hooks` objects exported by `mockUtility.ts` and `executor.ts` (parity with Python's `unittest.mock.patch`).
- `started_at` / `ended_at` use seconds (as in Python) for parity.
- Allure artifacts are written to disk only (no Java/native Allure binding).
