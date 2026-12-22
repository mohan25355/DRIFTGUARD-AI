import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config/env.js";
import { runDriftGuardSession } from "../src/omega/scheduler.js";
import { DurableStateStore } from "../src/omega/state-store.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Omega Autonomous Workflow", () => {
  it("runs a real @future-agi/omega-core workflow cycle and writes durable checkpoints", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-omega-"));
    tempDirs.push(dir);

    const config = loadConfig({
      DRIFTGUARD_WORKSPACE: process.cwd(),
      DRIFTGUARD_RUNS_DIR: join(dir, "runs"),
      DRIFTGUARD_REPORTS_DIR: join(dir, "reports"),
      DRIFTGUARD_STATE_DIR: join(dir, "state"),
      SONAR_PROJECT_KEY: "",
      SONAR_TOKEN: ""
    });

    const state = await runDriftGuardSession({
      config,
      mode: "single",
      dryRun: true,
      skipVerificationCommands: true
    });

    expect(state.status).toBe("completed");
    expect(state.cycle).toBe(1);
    expect(state.apiDrift?.breakingChanges).toBeGreaterThanOrEqual(4);
    expect(state.qualityGate.status).toBe("UNCONFIGURED");

    const store = new DurableStateStore(config.stateDir);
    const history = store.readCheckpointHistory();
    expect(history.length).toBeGreaterThanOrEqual(3);
    expect(store.readCheckpoint()?.completedNodeIds).toContain("scout_collect");
  });
});
