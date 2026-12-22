import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildMorningReport, formatDuration, renderMorningReportMarkdown, writeMorningReportFiles } from "../src/reporting/morning-report.js";
import type { RunStateSnapshot } from "../src/types/index.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Morning Report", () => {
  it("formats duration and writes markdown/json handover files", () => {
    expect(formatDuration(21_665_000)).toBe("6h 01m 05s");

    const state: RunStateSnapshot = {
      runId: "night-test",
      mode: "night-shift",
      startedAt: "2026-12-22T00:00:00.000Z",
      updatedAt: "2026-12-22T06:00:00.000Z",
      finishedAt: "2026-12-22T06:00:00.000Z",
      status: "completed",
      currentAgent: "guardian",
      currentStage: "completed",
      cycle: 12,
      targetDurationMs: 21_600_000,
      elapsedMs: 21_600_000,
      issuesDetected: 4,
      candidatesSelected: 2,
      tasksAttempted: 2,
      tasksVerified: 1,
      tasksFailed: 0,
      tasksBlocked: 1,
      awaitingApproval: 1,
      qualityGate: {
        status: "OK",
        projectKey: "mohan25355_DRIFTGUARD-AI",
        conditions: [],
        checkedAt: "2026-12-22T06:00:00.000Z"
      },
      tasks: [
        {
          taskId: "t1",
          idempotencyKey: "k1",
          issueKey: "ISS-1",
          rule: "ts:S1",
          filePath: "src/a.ts",
          severity: "MINOR",
          type: "CODE_SMELL",
          risk: "safe",
          status: "verified",
          attempts: 1,
          changedFiles: ["src/a.ts"],
          regressionTests: [],
          startedAt: "2026-12-22T01:00:00.000Z"
        },
        {
          taskId: "t2",
          idempotencyKey: "k2",
          issueKey: "ISS-2",
          rule: "ts:S2",
          filePath: "src/auth.ts",
          severity: "BLOCKER",
          type: "VULNERABILITY",
          risk: "high",
          status: "awaiting_approval",
          attempts: 0,
          changedFiles: [],
          regressionTests: [],
          startedAt: "2026-12-22T01:05:00.000Z",
          blockedReason: "High-risk security path"
        }
      ],
      pullRequests: [],
      recoveryHistory: [],
      estimatedCostUsd: null,
      costNote: "No paid LLM used"
    };

    const report = buildMorningReport(state, "runs/night-test.jsonl");
    expect(report.durationHuman).toBe("6h 00m 00s");
    expect(report.completedTasks).toHaveLength(1);
    expect(report.pendingApprovals).toHaveLength(1);

    const md = renderMorningReportMarkdown(report);
    expect(md).toContain("DRIFTGUARD AI — Morning Engineering Report");
    expect(md).toContain("6h 00m 00s");

    const dir = mkdtempSync(join(tmpdir(), "dg-report-"));
    tempDirs.push(dir);
    const written = writeMorningReportFiles(dir, report);
    expect(existsSync(written.markdownPath)).toBe(true);
    expect(existsSync(written.latestJsonPath)).toBe(true);
    expect(readFileSync(written.latestMarkdownPath, "utf8")).toContain("ISS-1");
  });
});
