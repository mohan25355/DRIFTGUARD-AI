# DRIFTGUARD AI — Pull-the-Plug Crash Recovery Evidence

Genuine OS-process `SIGKILL` recovery test executed via `npm run crash-test` (`src/omega/crash-test.ts`).

## Verified Run Summary (Latest Phase 4 Execution)

- **Run ID:** `pull-the-plug-1797928557487`
- **Audit Log:** `runs/pull-the-plug-1797928557487.jsonl`
- **Recovery Ledger:** `.driftguard/recovery-history.jsonl`
- **Timestamp:** `2026-12-22T08:36:02.470Z`
- **Killed OS Process:** PID `14084` (`SIGKILL` sent during in-flight `guardian_gate`)
- **Saved Checkpoint Before Crash:** `phase: "after_superstep"`, `superstep: 2`
- **Completed Nodes Skipped on Resume:** `["input", "scout_scan", "engineer_patch"]`
- **Resumed Node:** `["guardian_gate"]`
- **Verified Step Execution Counts:**
  - `scout_scan`: **1** (NOT re-executed after crash)
  - `engineer_patch`: **1** (NOT re-executed after crash)
  - `guardian_gate`: **2** (re-executed cleanly after crash)
- **Final Resumed Status:** `succeeded` (`verified: true`)
- **Output:** `"Recovery complete: Run pull-the-plug-1797928557487 gate=OK patched=true."`

*(Prior verified execution also retained in `runs/pull-the-plug-1797925287735.jsonl` — PID `20132`, identical resume invariant.)*

## Honest Architectural Note

Omega prints `[OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT]` because no external durable tool journal is attached. Completed supersteps never re-run; only the in-flight step interrupted by `SIGKILL` re-runs, which is guarded by isolated branches and deterministic SHA-256 idempotency keys (`completed-keys.json`).
