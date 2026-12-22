import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { executePullThePlugTest } from "../src/omega/crash-test.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("Pull-the-Plug Crash Recovery (Omega)", () => {
  it("kills a live Omega workflow child process and resumes without duplicating completed steps", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-crash-"));
    tempDirs.push(dir);

    const result = await executePullThePlugTest({
      dir,
      runId: "vitest-crash-recovery",
      childScriptArgs: {
        command: process.execPath,
        args: ["--import", "tsx", join(process.cwd(), "src", "cli", "index.ts"), "__crash-test-child", dir, "vitest-crash-recovery"]
      }
    });

    expect(result.passed).toBe(true);
    expect(result.resumedStatus).toBe("succeeded");
    expect(result.completedBeforeCrash).toContain("scout_scan");
    expect(result.completedBeforeCrash).toContain("engineer_patch");
    expect(result.stepExecutionCounts.scout_scan).toBe(1);
    expect(result.stepExecutionCounts.engineer_patch).toBe(1);
    expect(result.stepExecutionCounts.guardian_gate).toBeGreaterThanOrEqual(2);
  });
});
