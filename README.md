# DRIFTGUARD AI

> **"Your code works while you sleep. We make sure it still works when you wake up."**

**Autonomous Overnight Software Reliability Engineer** built by **EAGLES EYE** (**Mohanasundaram B**, **Selvadharshini K**) for **WeMakeDevs NIGHT SHIFT 2026**.

## 1. Problem

Teams ship quickly during the day, leaving behind code smells, bugs, vulnerabilities, and silent OpenAPI breaking changes. Overnight maintenance scripts are often brittle: they lack crash recovery, risk mutating protected branches, bypass quality gates, or report progress without verifiable evidence.

## 2. Solution

**DRIFTGUARD AI** coordinates three autonomous agents inside a real **Future AGI Omega** durable workflow, backed by **SonarQube Cloud**, **Sonar Tirion**, strict security guardrails, redacted JSONL audit logs, crash-safe checkpoint recovery, and a live 7-view operations dashboard.

## 3. Three-Agent Architecture

- **SCOUT** — Fetches live open issues and Quality Gate status from SonarQube Cloud, runs structural OpenAPI 3.x drift analysis and static consumer impact scans, classifies risk (`safe` / `moderate` / `high`), and ranks candidates.
- **ENGINEER** — Checks out isolated working branches (`driftguard/*`, never `main`), invokes **Sonar Tirion CLI** for minimal repairs, tracks changed files via `parsePorcelainChangedFiles()`, and escalates high-risk issues for human approval.
- **GUARDIAN** — Runs allowlisted checks (`typecheck`, `lint`, `build`, `test`, `git diff --check`) and re-checks the live SonarQube Quality Gate. Never trusts agent text claims; stays fail-closed when any check fails or Quality Gate is not `OK`.

```mermaid
flowchart LR
  SQ["SonarQube Cloud"] --> SCOUT["SCOUT Agent"]
  OAPI["OpenAPI Specs"] --> SCOUT
  SCOUT --> ENG["ENGINEER Agent"]
  ENG -->|"Isolated driftguard/* branch"| TIR["Sonar Tirion CLI"]
  TIR --> GUARD["GUARDIAN Agent"]
  GUARD -->|"typecheck, lint, build, test, Gate"| CHK{"Passed?"}
  CHK -->|"Yes + Safe"| PR["GitHub PR (when GITHUB_TOKEN set)"]
  CHK -->|"No"| BLK["BLOCKED / Escalate"]
  SCOUT -.-> CP["Omega Checkpoints & JSONL Logs"]
  ENG -.-> CP
  GUARD -.-> CP
  CP --> UI["Dashboard & Morning Report"]
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [submission-assets/evidence-index.md](submission-assets/evidence-index.md).

## 4. Future AGI Omega Integration

Uses official packages `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` (`v1.9.0`) via `defineWorkflow` and `AgentWorkflowRunner` (`src/omega/workflow.ts`). Every superstep persists atomic `.tmp` + `renameSync` checkpoints on `workflow.checkpointed` events.

## 5. Sonar Tirion Integration

Integrates **Sonar Tirion CLI `0.6.0.998`** (`src/tirion/runner.ts`) using `--prompt`, `--cd`, `--mode build`, `--access workspace`, bounded `--timeout`, and `--prompt-permission-mode allow-and-record`.
- Verified live routing: GitHub Copilot (`Build: gpt-5.4-nano xhigh`, `Utility: gpt-4o-mini`, `Fallback: gpt-4.1`).
- Real Tirion-authored repairs (`34a2e68`, merged via `ebbc621`) resolved **7 live SonarQube issues** (`2× typescript:S2871` critical bugs + `5× typescript:S8786` regex smells).

## 6. SonarQube Cloud Integration

- **Project:** [`mohan25355_DRIFTGUARD-AI`](https://sonarcloud.io/project/overview?id=mohan25355_DRIFTGUARD-AI) (`public`, Automatic Analysis bound to GitHub)
- **Baseline (`31788b9`):** `15` open issues (`2` bugs, `8` vulnerabilities, `5` smells), Quality Gate `NONE`
- **After Tirion repairs + hardening (`65feb10` / `a168c9e`):** **`Quality Gate: OK`** (5/5 conditions green: Reliability A, Security A, Maintainability A, new dup `0.0%`, hotspots reviewed `100.0%`) — **`0` bugs, `0` vulnerabilities, `0` security hotspots**, `1` open smell (`typescript:S2310`, `src/api-drift/consumers.ts:64`, repaired on branch `driftguard/final-submission` pending merge/push to `main`).

## 7. Guardian Verification

Every cycle executes allowlisted commands (`npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, `git diff --check`) plus live SonarQube Quality Gate validation. During the 6-hour run, Guardian passed `62/62` sub-check suites and honestly stayed fail-closed (`passed: false`) for the first `30` checks while Quality Gate was `NONE`, then flipped to `30` overall `PASSED` checks once `main` reached `OK`.

## 8. Six-Hour Unattended Execution Evidence

- **Log:** [`runs/night-shift-2026-12-22T08-36-23-528Z.jsonl`](runs/night-shift-2026-12-22T08-36-23-528Z.jsonl)
- **Window:** `2026-12-22T08:36:23.787Z` (`14:06:23 IST`) → `2026-12-22T14:39:49.211Z` (`20:09:49 IST`)
- **Duration:** **`6h 03m 25s`** (`6.0571h`, exit `0`, status `completed`)
- **Metrics:** `1,024` JSONL events (`0` malformed, `0` non-monotonic, max gap `300.1s`), `67` unique cycles (`5` transient workflow-level failures auto-survived), `502` Omega checkpoints, `64` live SonarQube fetches (`31` saw `15` issues/`NONE`, `33` saw `1` issue/`OK`), `62` Guardian checks, `0` error-level log events, `0` secret hits.
- **Morning Report:** [`reports/latest.md`](reports/latest.md)
- **Important distinction:** The 6-hour run executed in safe read-only `--dry-run` monitoring mode (`125` tasks explicitly blocked with `"Dry-run mode active: no code modifications executed."`). Real Tirion code repairs (`34a2e68`) and the 4 isolated live non-dry-run experiments (`runs-live-proof/*`) were run separately.

## 9. Crash Recovery Evidence (Pull-the-Plug Test)

Verified twice with real OS-process `SIGKILL` via `npm run crash-test`:
- [`runs/pull-the-plug-1797925287735.jsonl`](runs/pull-the-plug-1797925287735.jsonl) — PID `20132` killed at `after_superstep` superstep `2`
- [`runs/pull-the-plug-1797928557487.jsonl`](runs/pull-the-plug-1797928557487.jsonl) — PID `14084` killed at `after_superstep` superstep `2`
- Both verified: skipped `["input", "scout_scan", "engineer_patch"]`, resumed `["guardian_gate"]`, counts `scout_scan: 1`, `engineer_patch: 1`, `guardian_gate: 2`, `resumedStatus: "succeeded"`.

## 10. Installation & Execution

```bash
git clone https://github.com/mohan25355/DRIFTGUARD-AI.git
cd DRIFTGUARD-AI
npm install
npm --prefix dashboard install
cp .env.example .env   # Fill in SONAR_ORGANIZATION, SONAR_PROJECT_KEY, SONAR_TOKEN
```

Key commands:
```bash
npm run doctor         # Verify Node, Git, Omega, Tirion, SonarQube, GitHub readiness
npm run build:all      # Build TypeScript backend + React dashboard
npm run typecheck      # Strict TypeScript check
npm run lint           # ESLint
npm test               # Full Vitest suite
npm run scout          # Live SonarQube fetch & risk ranking
npm run api-drift      # OpenAPI 3.x drift + consumer impact scan
npm run run:once       # Single Omega cycle (--dry-run for safe monitoring)
npm run night-shift    # Continuous unattended loop (--hours 6 --interval 300)
npm run crash-test     # Reproducible SIGKILL pull-the-plug recovery test
npm run report         # Regenerate Morning Engineering Report
npm run serve          # Live API + 7-view dashboard at http://127.0.0.1:4100
```

## 11. Known Limitations & Honest Competition Status

- **6-hour run mode:** Executed with `--dry-run` (monitoring + Guardian verification); live Tirion repairs (`34a2e68`) were performed separately.
- **Live isolated non-dry-run Omega + Tirion experiments:** Four isolated attempts documented honestly (`fixes_attempted=1`, `fixes_verified=0`, `blocked=1`). `gpt-5.4-nano` hit timeout retrying sandboxed shell checks (`verification_reminder=true`); `gpt-4.1` completed faster (`1m 02s`) but exited `incomplete` due to Windows sandbox `npx` check failure and introduced a semantic bug (caught & rejected in review).
- **Remaining cloud issue:** `typescript:S2310` (`src/api-drift/consumers.ts:64`) is fixed safely by `normalizeApiPath` on branch `driftguard/final-submission`; SonarCloud still shows `1` open issue on `main` until that branch is merged/pushed.
- **GitHub PR creation:** Unit-tested with mocked `fetch`; live PR creation requires setting `GITHUB_TOKEN`.
- **Omega handover prose:** Uses `local-deterministic-summary` when no cloud LLM API key (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`) is configured; all tool steps execute live code.
- **Demo video:** [`submission-assets/demo.mp4`](submission-assets/demo.mp4) (`131.32s`, `1920×1080` H.264 + AAC) captures the real live dashboard mid-run (~`2.7h` elapsed) and is truthfully labeled *in progress*.
- **Mid-cycle resume:** `crash-test.ts` calls Omega `runner.resume()`; `scheduler.ts` (`npm run resume`) restores run state/idempotency keys and starts a fresh cycle.
- **Omega tool journal warning:** Emits `[OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT]`; in-flight tool steps re-run on crash, guarded by isolated branches and SHA-256 idempotency keys.

## License

MIT License — © 2026 EAGLES EYE (Mohanasundaram B, Selvadharshini K). See [LICENSE](LICENSE).
