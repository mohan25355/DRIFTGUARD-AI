import { describe, expect, it, vi } from "vitest";
import { SonarQubeClient, classifyIssueRisk, normalizeComponentPath, prioritizeIssues } from "../src/sonarqube/client.js";
import type { SonarIssue } from "../src/types/index.js";

const sampleIssues: SonarIssue[] = [
  {
    key: "ISS-SMELL",
    rule: "typescript:S1135",
    severity: "MINOR",
    type: "CODE_SMELL",
    component: "org_proj:src/utils/format.ts",
    filePath: "src/utils/format.ts",
    line: 14,
    message: "Complete the task associated to this TODO comment.",
    tags: [],
    status: "OPEN",
    source: "sonarqube"
  },
  {
    key: "ISS-SEC",
    rule: "typescript:S2068",
    severity: "BLOCKER",
    type: "VULNERABILITY",
    component: "org_proj:src/auth/login.ts",
    filePath: "src/auth/login.ts",
    line: 42,
    message: "Hardcoded credential detected.",
    tags: ["cwe", "security"],
    status: "OPEN",
    source: "sonarqube"
  }
];

describe("SonarQube Client & Risk Prioritization", () => {
  it("reports UNCONFIGURED honestly when credentials are missing", async () => {
    const client = new SonarQubeClient({
      hostUrl: "https://sonarcloud.io",
      projectKey: "",
      token: ""
    });
    const gate = await client.getQualityGateStatus();
    expect(gate.status).toBe("UNCONFIGURED");
    await expect(client.searchOpenIssues()).rejects.toThrow(/not configured/i);
  });

  it("retrieves real-shaped issues and quality gate from API", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("/api/issues/search")) {
        return new Response(JSON.stringify({ issues: sampleIssues }), { status: 200 });
      }
      if (s.includes("/api/qualitygates/project_status")) {
        return new Response(
          JSON.stringify({
            projectStatus: {
              status: "OK",
              conditions: [{ status: "OK", metricKey: "new_bugs", comparator: "GT", errorThreshold: "0", actualValue: "0" }]
            }
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    });

    const client = new SonarQubeClient({
      hostUrl: "https://sonarcloud.io",
      organization: "mohan25355",
      projectKey: "mohan25355_DRIFTGUARD-AI",
      token: "test-token",
      branch: "main",
      fetchImpl: fetchMock
    });

    const issues = await client.searchOpenIssues();
    expect(issues).toHaveLength(2);
    expect(issues[0].filePath).toBe("src/utils/format.ts");

    const gate = await client.getQualityGateStatus();
    expect(gate.status).toBe("OK");
    expect(gate.conditions[0].metricKey).toBe("new_bugs");
    expect(normalizeComponentPath("proj:src/a.ts", "proj")).toBe("src/a.ts");
  });

  it("classifies security/auth blockers as high risk and suppresses completed keys", () => {
    expect(classifyIssueRisk(sampleIssues[0], 1).risk).toBe("safe");
    expect(classifyIssueRisk(sampleIssues[1], 1).risk).toBe("high");

    const ranked = prioritizeIssues(sampleIssues, { requireApprovalForHighRisk: true });
    expect(ranked[0].issue.key).toBe("ISS-SMELL");
    expect(ranked[0].eligibleForAutoRepair).toBe(true);
    expect(ranked[1].issue.key).toBe("ISS-SEC");
    expect(ranked[1].requiresHumanApproval).toBe(true);
    expect(ranked[1].eligibleForAutoRepair).toBe(false);

    const suppressed = prioritizeIssues(sampleIssues, {
      completedKeys: new Set([ranked[0].idempotencyKey])
    });
    expect(suppressed.find((c) => c.issue.key === "ISS-SMELL")?.eligibleForAutoRepair).toBe(false);
  });
});
