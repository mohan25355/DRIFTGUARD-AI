import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DurableStateStore } from "../src/omega/state-store.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("DurableStateStore", () => {
  it("persists checkpoints atomically, tracks history, and prevents duplicate task keys", () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-state-"));
    tempDirs.push(dir);
    const store = new DurableStateStore(dir);

    store.saveCheckpoint({
      runId: "run-1",
      workflowRunId: "wf-1",
      phase: "after_superstep",
      superstep: 2,
      completedNodeIds: ["input", "scout_collect"],
      nextNodeIds: ["engineer_repair"],
      savedAt: "2026-12-22T07:00:00.000Z",
      state: { ok: true }
    });

    expect(store.readCheckpoint()?.superstep).toBe(2);
    expect(store.readCheckpointHistory()).toHaveLength(1);

    store.markKeyCompleted("dg-abc123");
    store.markKeyCompleted("dg-abc123");
    expect(store.hasCompletedKey("dg-abc123")).toBe(true);
    expect(store.readCompletedKeys().size).toBe(1);

    store.recordRecoveryEvent({
      timestamp: "2026-12-22T07:01:00.000Z",
      runId: "run-1",
      previousCheckpointPhase: "after_superstep",
      previousSuperstep: 2,
      resumedFromNodeIds: ["engineer_repair"],
      skippedCompletedNodeIds: ["input", "scout_collect"],
      reason: "test",
      verified: true
    });
    expect(store.readRecoveryHistory()).toHaveLength(1);
  });
});
