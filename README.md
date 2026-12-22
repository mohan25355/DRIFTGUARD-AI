# DRIFTGUARD AI

> **"Your code works while you sleep. We make sure it still works when you wake up."**

**Autonomous Overnight Software Reliability Engineer** built by **EAGLES EYE** (**MOHANASUNDARAM B**, **SELVADHARSHINI K**) for the **WeMakeDevs NIGHT SHIFT 2026** hackathon.

## Problem Statement

Software teams ship fast during the day, leaving behind code smells, bugs, vulnerabilities, flaky regressions, and silent OpenAPI breaking changes. Overnight maintenance scripts are typically brittle — they either lack durable crash recovery, blindly edit protected branches, ignore quality gates, or fabricate progress summaries without verifiable evidence.

## Solution & Innovation

**DRIFTGUARD AI** coordinates three specialized autonomous agents inside a real **Future AGI Omega** (`@future-agi/omega-core`) durable workflow:

- **SCOUT** — Fetches real open issues and Quality Gate status from **SonarQube Cloud**, compares OpenAPI 3.x specifications for breaking contract drift, scans the codebase for impacted consumers, classifies repair risk (`safe` / `moderate` / `high`), and ranks candidates by safety and impact.
- **ENGINEER** — Receives prioritized candidates from Scout, creates isolated working branches (`driftguard/*`, never `main`), and delegates actual code modifications to **Sonar's Tirion coding agent CLI** with bounded timeouts and `fail-on-ask` headless permission guards.
- **GUARDIAN** — Runs allowlisted verification checks (`typecheck`, `lint`, `build`, `test`, `git diff --check`), re-checks the **SonarQube Quality Gate**, rejects unsafe patches, escalates high-risk changes for human approval, and permits GitHub pull request creation only after validation succeeds.

### Key Capabilities

- **Evidence-First Repair** — Every task records issue key, rule, risk classification, branch, changed files, Tirion execution result, verification checks, and timestamped audit log entries.
- **API Drift Intelligence** — Structural OpenAPI 3.x comparison (removed endpoints/methods, removed fields, type changes, newly required fields/params, removed enum values), static consumer impact scan, and executable Vitest regression test generation.
- **Durable Checkpoints & Pull-the-Plug Recovery** — Atomic `.tmp` + `renameSync` checkpoint persistence driven directly by Omega's `workflow.checkpointed` event stream. Hard-killed processes (`SIGKILL`) resume from the last saved superstep without repeating completed steps.
- **Bounded Retries & Idempotency** — Exponential backoff retries, explicit `blocked` / `failed` / `awaiting_approval` states, and SHA-256 idempotency keys preventing duplicate repair attempts.
- **Structured Audit Trail & Morning Report** — Append-only JSONL logs with automatic secret redaction and generated Markdown + JSON handover reports.
- **Live Operations Dashboard** — Dark navy/cyan/violet React ops UI serving real backend state across 7 views (Overview, Agent Command Center, SonarQube Intel, API Compatibility, Recovery Center, Pull Requests, Morning Report).

## Architecture

```mermaid
flowchart LR
  SQ["SonarQube Cloud"] --> SCOUT["SCOUT Agent"]
  OAPI["OpenAPI Specs"] --> SCOUT
  SCOUT -->|"Prioritized Safe Candidates"| ENG["ENGINEER Agent"]
  ENG -->|"Isolated Branch Repair"| TIR["Sonar Tirion CLI"]
  TIR --> GUARD["GUARDIAN Agent"]
  GUARD -->|"Tests, Build, Lint, Quality Gate"| CHK{"Pass?"}
  CHK -->|"Yes + Safe"| PR["GitHub Pull Request"]
  CHK -->|"No"| BLK["BLOCKED / Retry"]
  CHK -->|"High Risk"| HUM["Human Approval"]
  SCOUT -.-> CP["Omega Checkpoints & JSONL Logs"]
  ENG -.-> CP
  GUARD -.-> CP
  CP --> RPT["Morning Report & Dashboard"]
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed component boundaries and durability guarantees.

## Tech Stack

- **Autonomous Runtime:** `@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory` (v1.9.0)
- **Coding Agent:** Sonar Tirion CLI (`tirion 0.6.0.998`)
- **Quality & Gate Enforcement:** SonarQube Cloud REST API + GitHub Actions `SonarSource/sonarqube-scan-action@v5`
- **Backend & CLI:** Node.js 22, TypeScript 5.8, Express 5, Zod, YAML
- **Testing & Linting:** Vitest 3 (`v8` coverage), ESLint 9
- **Dashboard:** React 19, Vite 6, Tailwind CSS 4, Lucide icons

## Setup & Installation

```bash
git clone https://github.com/mohan25355/DRIFTGUARD-AI.git
cd DRIFTGUARD-AI

# Install backend + Omega dependencies
npm install

# Install dashboard dependencies
npm --prefix dashboard install

# Configure environment variables (never commit .env)
cp .env.example .env
```

### Install Sonar Tirion CLI

Windows (PowerShell):
```powershell
$installer = (iwr -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/tirioncode/tirion/main/install.ps1').Content
& ([scriptblock]::Create([string]$installer)) -NoApp
```

macOS / Linux:
```bash
curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh
```

Then configure your provider credentials with `tirion auth`.

## Environment Variables

See [.env.example](.env.example) for the full list. Key variables:

| Variable | Purpose |
| --- | --- |
| `SONAR_HOST_URL` | SonarQube Cloud URL (`https://sonarcloud.io`) |
| `SONAR_ORGANIZATION` | SonarCloud organization slug |
| `SONAR_PROJECT_KEY` | SonarCloud project key |
| `SONAR_TOKEN` | SonarCloud API token (secret) |
| `TIRION_BIN` | Path to `tirion` executable |
| `TIRION_ENABLE_WRITES` | `false` by default (safe read-only mode); set `true` only for isolated branch repairs |
| `OMEGA_LIVE_MODEL` | Optional live LLM (`openai:gpt-4o-mini` / `anthropic:...`) |
| `GITHUB_TOKEN` | Fine-grained PAT for pull request creation (secret) |
| `DRIFTGUARD_ALLOW_AUTO_PR` | `false` by default; set `true` to open PRs after Guardian checks pass |

## Running Commands

```bash
# Check environment, Tirion, Omega, SonarQube, and GitHub readiness
npm run doctor

# Build backend + dashboard
npm run build:all

# Run automated verification
npm run typecheck
npm run lint
npm run test:coverage

# Fetch & rank live SonarQube issues
npm run scout

# Run OpenAPI drift detection + consumer scan
npm run api-drift

# Execute a single Omega autonomous cycle
npm run run:once -- --dry-run

# Run unattended 6-hour night shift
npm run night-shift -- --hours 6 --interval 300

# Resume an interrupted night shift from the saved Omega checkpoint
npm run resume

# Execute the real SIGKILL pull-the-plug crash recovery verification
npm run crash-test

# Regenerate Morning Engineering Report from latest run state
npm run report

# Launch live API + dashboard at http://127.0.0.1:4100
npm run serve
```

## Crash Recovery (Pull-the-Plug Test)

`npm run crash-test` executes an actual Omega `AgentWorkflowRunner` workflow in a child OS process, waits until `guardian_gate` starts after `scout_scan` and `engineer_patch` have been checkpointed to disk, sends a real `SIGKILL`, and resumes the workflow in a brand-new process from `checkpoint.json`.

Verified outcome invariant:
- `scout_scan` execution count: **1** (skipped on resume)
- `engineer_patch` execution count: **1** (skipped on resume)
- `guardian_gate` execution count: **≥ 2** (re-executed after crash)
- Resumed workflow status: **`succeeded`**

## Security

- Strict workspace path confinement (`resolveInsideWorkspace`)
- Protected branch enforcement (`main`, `master`, `production` blocked)
- Allowlisted verification commands only (no arbitrary repo shell execution)
- Sensitive file protection (`.env`, `.git/`)
- Automatic secret redaction in structured JSONL audit logs
- High-risk issues automatically escalated to `awaiting_approval`

See [SECURITY.md](SECURITY.md) for details.

## Honest Limitations

- Live SonarQube Cloud scanning and issue repair loops require connecting `mohan25355/DRIFTGUARD-AI` on sonarcloud.io and providing `SONAR_TOKEN`.
- Live Tirion code modifications require configuring a provider API key via `tirion auth`.
- Without an external LLM API key in `.env`, the Omega handover summary step uses a clearly labeled deterministic local synthesizer (`local-deterministic-summary`), while all Scout/Engineer/Guardian tools execute live code.
- The qualifying unattended 6-hour run log and recorded demo video (`demo/demo.mp4`) must be generated genuinely after credentials are connected — none are fabricated here.

## License

MIT License — © 2026 EAGLES EYE (MOHANASUNDARAM B, SELVADHARSHINI K). See [LICENSE](LICENSE).
