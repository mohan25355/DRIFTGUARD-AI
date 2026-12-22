import { describe, expect, it } from "vitest";
import { TirionRunner, buildRepairPrompt, parsePorcelainChangedFiles } from "../src/tirion/runner.js";
import type { PrioritizedCandidate } from "../src/types/index.js";

const candidate: PrioritizedCandidate = {
  id: "ISS-1",
  idempotencyKey: "dg-1234",
  issue: {
    key: "ISS-1",
    rule: "typescript:S1135",
    severity: "MINOR",
    type: "CODE_SMELL",
    component: "proj:src/a.ts",
    filePath: "src/a.ts",
    line: 10,
    message: "Resolve TODO comment",
    tags: [],
    status: "OPEN",
    source: "sonarqube"
  },
  risk: "safe",
  riskReasons: ["Localized issue"],
  safetyScore: 95,
  impactScore: 35,
  priorityScore: 68,
  eligibleForAutoRepair: true,
  requiresHumanApproval: false,
  repeatedCount: 1,
  relatedFiles: ["src/a.ts"]
};

describe("TirionRunner", () => {
  it("builds a scoped repair prompt that protects main", () => {
    const prompt = buildRepairPrompt(candidate, "driftguard/fix-iss-1");
    expect(prompt).toContain("driftguard/fix-iss-1");
    expect(prompt).toContain("never switch to or modify main/master");
    expect(prompt).toContain("typescript:S1135");
    expect(prompt).toContain("src/a.ts:10");
  });

  it("reports unavailable honestly when explicitly configured with missing binary", async () => {
    const runner = new TirionRunner({
      bin: "C:/nonexistent/tirion-missing-bin.exe",
      workspaceRoot: process.cwd(),
      enableWrites: false
    });
    const res = await runner.runPrompt("test");
    expect(res.executed).toBe(false);
    expect(res.error).toMatch(/not installed|not found/i);
  });

  it("preserves full paths when parsing git status --porcelain lines", () => {
    const sample = [
      " M src/api-drift/consumers.ts",
      "M  src/tirion/runner.ts",
      "?? tests/api-drift.test.ts",
      "A  src/omega/workflow.ts",
      ""
    ].join("\n");
    expect(parsePorcelainChangedFiles(sample)).toEqual([
      "src/api-drift/consumers.ts",
      "src/tirion/runner.ts",
      "tests/api-drift.test.ts",
      "src/omega/workflow.ts"
    ]);
  });
});
