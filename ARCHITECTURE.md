# DRIFTGUARD AI — Architecture

## Design Goals

1. **Real Sponsor Tooling:** Direct use of `@future-agi/omega-core` (orchestration + checkpoints), Sonar Tirion CLI (code changes), and SonarQube Cloud (issue detection + Quality Gate).
2. **Fail-Closed Safety:** Protected branches cannot be mutated; only allowlisted verification commands execute; high-risk security/auth/payment/migration issues require human approval; secrets are redacted from audit logs.
3. **Crash Durability:** Atomic checkpoint persistence (`.tmp` write + `renameSync`) after every Omega superstep, plus a persistent SHA-256 idempotency ledger (`completed-keys.json`).
4. **Honest Telemetry:** Every API endpoint and dashboard panel reads live files/APIs directly. Missing integrations report `UNCONFIGURED` / `missing` rather than simulated metrics.

## Module Breakdown

| Module | Responsibility |
| --- | --- |
| `src/config/env.ts` | Zod-validated runtime configuration and secret-free public summary |
| `src/types/index.ts` | Shared TypeScript domain contracts |
| `src/logging/audit-logger.ts` | Append-only JSONL audit logger with secret redaction & crash-tolerant reader |
| `src/security/guard.ts` | Path traversal guard, protected branch guard, command allowlist, idempotency keys |
| `src/sonarqube/client.ts` | SonarQube Cloud / Server Web API client + risk classification & prioritization |
| `src/api-drift/comparator.ts` | OpenAPI 3.x YAML/JSON structural diffing and breaking-change classification |
| `src/api-drift/consumers.ts` | Static consumer impact scanner across codebase |
| `src/api-drift/test-generator.ts` | Executable Vitest regression test generator for detected contract drift |
| `src/tirion/runner.ts` | Headless Sonar Tirion CLI wrapper (`--prompt`, `--cd`, `--mode`, `--timeout`, `--prompt-permission-mode`) |
| `src/github/client.ts` | Isolated git branch manager + GitHub REST API PR listing/creation |
| `src/verification/runner.ts` | Allowlisted verification runner (`typecheck`, `lint`, `build`, `test`, `git diff --check`) + Quality Gate check |
| `src/omega/state-store.ts` | Atomic checkpoints, checkpoint history, run state snapshot, completed-keys ledger, recovery history |
| `src/omega/provider.ts` | Live LLM provider binding (OpenAI / Anthropic via Omega) or explicit `local-deterministic-summary` |
| `src/omega/workflow.ts` | `@future-agi/omega-core` `defineWorkflow` + `AgentWorkflowRunner` pipeline (Scout → Engineer → Guardian → Handover) |
| `src/omega/scheduler.ts` | Continuous unattended Night Shift loop with bounded retries & exponential backoff |
| `src/omega/crash-test.ts` | Reproducible OS-process `SIGKILL` pull-the-plug recovery verification |
| `src/reporting/morning-report.ts` | Evidence-backed Markdown + JSON handover report generator |
| `src/server/api.ts` | Express 5 REST API + static dashboard host |
| `src/cli/index.ts` | Unified CLI (`doctor`, `scout`, `api-drift`, `run-once`, `night-shift`, `resume`, `crash-test`, `report`, `serve`) |
| `dashboard/` | React 19 + Vite 6 + Tailwind 4 dark operations UI |

## Durability & Resume Semantics

- Workflow checkpoints follow Future AGI Omega's cookbook `39-crash-safe-workflow` pattern.
- Each checkpoint is written to `checkpoint.json.<pid>.tmp` and atomically renamed to `checkpoint.json`.
- History records are appended to `checkpoints.jsonl`.
- Completed issue repairs are recorded by deterministic SHA-256 `idempotencyKey` in `completed-keys.json` so restarts never re-repair already-verified issues.
- The tool step currently in flight when a `SIGKILL` lands re-runs on resume (since no external durable tool journal is attached); therefore repair actions run on isolated branches and use deterministic idempotency keys.
