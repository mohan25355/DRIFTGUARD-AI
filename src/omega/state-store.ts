import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckpointRecord, RecoveryEvent, RunStateSnapshot } from "../types/index.js";

function atomicWriteJson(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  renameSync(tmpPath, filePath);
}

export class DurableStateStore {
  readonly stateDir: string;
  readonly checkpointFile: string;
  readonly checkpointHistoryFile: string;
  readonly runStateFile: string;
  readonly completedKeysFile: string;
  readonly recoveryHistoryFile: string;

  constructor(stateDir: string) {
    this.stateDir = stateDir;
    mkdirSync(this.stateDir, { recursive: true });
    this.checkpointFile = join(this.stateDir, "checkpoint.json");
    this.checkpointHistoryFile = join(this.stateDir, "checkpoints.jsonl");
    this.runStateFile = join(this.stateDir, "run-state.json");
    this.completedKeysFile = join(this.stateDir, "completed-keys.json");
    this.recoveryHistoryFile = join(this.stateDir, "recovery-history.jsonl");
  }

  saveCheckpoint(record: CheckpointRecord): void {
    atomicWriteJson(this.checkpointFile, record);
    appendFileSync(
      this.checkpointHistoryFile,
      `${JSON.stringify({
        savedAt: record.savedAt,
        runId: record.runId,
        workflowRunId: record.workflowRunId,
        phase: record.phase,
        superstep: record.superstep,
        completedNodeIds: record.completedNodeIds,
        nextNodeIds: record.nextNodeIds
      })}\n`,
      "utf8"
    );
  }

  readCheckpoint(): CheckpointRecord | null {
    if (!existsSync(this.checkpointFile)) return null;
    try {
      return JSON.parse(readFileSync(this.checkpointFile, "utf8")) as CheckpointRecord;
    } catch {
      return null;
    }
  }

  readCheckpointHistory(limit = 100): Omit<CheckpointRecord, "state">[] {
    if (!existsSync(this.checkpointHistoryFile)) return [];
    const lines = readFileSync(this.checkpointHistoryFile, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const sliced = limit > 0 && lines.length > limit ? lines.slice(-limit) : lines;
    const items: Omit<CheckpointRecord, "state">[] = [];
    for (const line of sliced) {
      try {
        items.push(JSON.parse(line) as Omit<CheckpointRecord, "state">);
      } catch {
        // Ignore truncated trailing line
      }
    }
    return items;
  }

  saveRunState(snapshot: RunStateSnapshot): void {
    atomicWriteJson(this.runStateFile, snapshot);
  }

  readRunState(): RunStateSnapshot | null {
    if (!existsSync(this.runStateFile)) return null;
    try {
      return JSON.parse(readFileSync(this.runStateFile, "utf8")) as RunStateSnapshot;
    } catch {
      return null;
    }
  }

  readCompletedKeys(): Set<string> {
    if (!existsSync(this.completedKeysFile)) return new Set<string>();
    try {
      const arr = JSON.parse(readFileSync(this.completedKeysFile, "utf8")) as string[];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set<string>();
    }
  }

  markKeyCompleted(idempotencyKey: string): void {
    const keys = this.readCompletedKeys();
    keys.add(idempotencyKey);
    atomicWriteJson(this.completedKeysFile, Array.from(keys).sort((a, b) => a.localeCompare(b)));
  }

  hasCompletedKey(idempotencyKey: string): boolean {
    return this.readCompletedKeys().has(idempotencyKey);
  }

  recordRecoveryEvent(event: RecoveryEvent): void {
    appendFileSync(this.recoveryHistoryFile, `${JSON.stringify(event)}\n`, "utf8");
  }

  readRecoveryHistory(limit = 50): RecoveryEvent[] {
    if (!existsSync(this.recoveryHistoryFile)) return [];
    const lines = readFileSync(this.recoveryHistoryFile, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const sliced = limit > 0 && lines.length > limit ? lines.slice(-limit) : lines;
    const events: RecoveryEvent[] = [];
    for (const line of sliced) {
      try {
        events.push(JSON.parse(line) as RecoveryEvent);
      } catch {
        // Ignore malformed line
      }
    }
    return events;
  }
}
