import type {
  IssueType,
  PrioritizedCandidate,
  QualityGateCondition,
  QualityGateResult,
  RiskLevel,
  Severity,
  SonarIssue
} from "../types/index.js";
import { createIdempotencyKey } from "../security/guard.js";

export interface SonarClientOptions {
  hostUrl: string;
  organization?: string;
  projectKey: string;
  token: string;
  branch?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const SEVERITY_IMPACT: Record<Severity, number> = {
  BLOCKER: 100,
  CRITICAL: 85,
  MAJOR: 60,
  MINOR: 35,
  INFO: 15
};

const TYPE_IMPACT_BONUS: Record<IssueType, number> = {
  VULNERABILITY: 20,
  BUG: 15,
  SECURITY_HOTSPOT: 10,
  API_DRIFT: 18,
  CODE_SMELL: 0
};

const HIGH_RISK_FILE_PATTERNS: RegExp[] = [
  /(auth|login|oauth|jwt|crypto|secret|credential|password|security|permission|rbac)/i,
  /(payment|billing|invoice|checkout|wallet|ledger)/i,
  /(migration|schema\.sql|prisma\/migrations|database)/i,
  /(\.github\/workflows|dockerfile|terraform|k8s|helm)/i,
  /(package\.json|package-lock\.json|pnpm-lock\.yaml)/i
];

const MODERATE_RISK_FILE_PATTERNS: RegExp[] = [
  /(config|env|router|server|api|client|middleware)/i
];

export function normalizeComponentPath(component: string, projectKey: string): string {
  if (projectKey && component.startsWith(`${projectKey}:`)) {
    return component.slice(projectKey.length + 1);
  }
  const colonIdx = component.indexOf(":");
  return colonIdx >= 0 ? component.slice(colonIdx + 1) : component;
}

export function classifyIssueRisk(
  issue: SonarIssue,
  repeatedCount: number
): { risk: RiskLevel; reasons: string[]; safetyScore: number } {
  const reasons: string[] = [];
  let score = 90;

  if (issue.type === "VULNERABILITY" || issue.type === "SECURITY_HOTSPOT") {
    score -= 35;
    reasons.push(`Security-sensitive issue type (${issue.type}) requires careful review`);
  }

  if (issue.severity === "BLOCKER") {
    score -= 20;
    reasons.push("Blocker severity increases blast radius");
  }

  if (HIGH_RISK_FILE_PATTERNS.some((p) => p.test(issue.filePath))) {
    score -= 45;
    reasons.push(`Touches high-risk path: ${issue.filePath}`);
  } else if (MODERATE_RISK_FILE_PATTERNS.some((p) => p.test(issue.filePath))) {
    score -= 18;
    reasons.push(`Touches shared infrastructure/API path: ${issue.filePath}`);
  }

  if (issue.type === "CODE_SMELL" && (issue.severity === "MINOR" || issue.severity === "INFO" || issue.severity === "MAJOR")) {
    score += 5;
    reasons.push("Localized maintainability issue suitable for minimal safe repair");
  }

  if (repeatedCount >= 3) {
    score -= 10;
    reasons.push(`Rule repeats ${repeatedCount} times; verify systemic impact`);
  }

  if (issue.tags.some((t) => /cwe|owasp|injection|sql|xss|ssrf|auth/i.test(t))) {
    score -= 30;
    reasons.push("Tagged with security standard (CWE/OWASP)");
  }

  const safetyScore = Math.max(0, Math.min(100, score));
  let risk: RiskLevel;
  if (safetyScore >= 70) {
    risk = "safe";
  } else if (safetyScore >= 40) {
    risk = "moderate";
  } else {
    risk = "high";
  }

  if (reasons.length === 0) {
    reasons.push("Standard localized issue with low blast radius");
  }

  return { risk, reasons, safetyScore };
}

export function prioritizeIssues(
  issues: SonarIssue[],
  options: { requireApprovalForHighRisk?: boolean; completedKeys?: Set<string> } = {}
): PrioritizedCandidate[] {
  const requireApprovalForHighRisk = options.requireApprovalForHighRisk ?? true;
  const completedKeys = options.completedKeys ?? new Set<string>();

  const ruleCounts = new Map<string, number>();
  const ruleFiles = new Map<string, Set<string>>();

  for (const issue of issues) {
    ruleCounts.set(issue.rule, (ruleCounts.get(issue.rule) ?? 0) + 1);
    const files = ruleFiles.get(issue.rule) ?? new Set<string>();
    files.add(issue.filePath);
    ruleFiles.set(issue.rule, files);
  }

  return issues
    .map((issue) => {
      const repeatedCount = ruleCounts.get(issue.rule) ?? 1;
      const { risk, reasons, safetyScore } = classifyIssueRisk(issue, repeatedCount);
      const impactScore = Math.min(
        100,
        (SEVERITY_IMPACT[issue.severity] ?? 30) + (TYPE_IMPACT_BONUS[issue.type] ?? 0) + Math.min(10, repeatedCount * 2)
      );
      const priorityScore = Math.round(safetyScore * 0.55 + impactScore * 0.45);
      const idempotencyKey = createIdempotencyKey([
        issue.source,
        issue.key,
        issue.rule,
        issue.filePath,
        String(issue.line ?? 0)
      ]);
      const alreadyDone = completedKeys.has(idempotencyKey);
      const requiresHumanApproval = requireApprovalForHighRisk && risk === "high";
      const eligibleForAutoRepair = !alreadyDone && !requiresHumanApproval && issue.status !== "CLOSED" && issue.status !== "RESOLVED";

      return {
        id: issue.key,
        idempotencyKey,
        issue,
        risk,
        riskReasons: reasons,
        safetyScore,
        impactScore,
        priorityScore,
        eligibleForAutoRepair,
        requiresHumanApproval,
        repeatedCount,
        relatedFiles: Array.from(ruleFiles.get(issue.rule) ?? []).sort((a, b) => a.localeCompare(b))
      };
    })
    .sort((a, b) => {
      if (a.eligibleForAutoRepair !== b.eligibleForAutoRepair) {
        return a.eligibleForAutoRepair ? -1 : 1;
      }
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return a.id.localeCompare(b.id);
    });
}

export class SonarQubeClient {
  private readonly hostUrl: string;
  private readonly organization?: string;
  private readonly projectKey: string;
  private readonly token: string;
  private readonly branch?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: SonarClientOptions) {
    let host = options.hostUrl;
    while (host.endsWith("/")) {
      host = host.slice(0, -1);
    }
    this.hostUrl = host;
    this.organization = options.organization;
    this.projectKey = options.projectKey;
    this.token = options.token;
    this.branch = options.branch;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  isConfigured(): boolean {
    return Boolean(this.hostUrl && this.projectKey && this.token);
  }

  private getAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.token}:`, "utf8").toString("base64")}`;
  }

  private async requestJson<T>(pathAndQuery: string): Promise<T> {
    if (!this.isConfigured()) {
      throw new Error("SonarQube client is not configured (SONAR_PROJECT_KEY and SONAR_TOKEN are required)");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${this.hostUrl}${pathAndQuery}`, {
        method: "GET",
        headers: {
          Authorization: this.getAuthHeader(),
          Accept: "application/json"
        },
        signal: controller.signal
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(`SonarQube API ${response.status}: ${body.slice(0, 300)}`);
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async searchOpenIssues(pageSize = 50): Promise<SonarIssue[]> {
    const params = new URLSearchParams({
      componentKeys: this.projectKey,
      resolved: "false",
      ps: String(Math.min(Math.max(pageSize, 1), 100))
    });
    if (this.organization) params.set("organization", this.organization);
    if (this.branch) params.set("branch", this.branch);

    interface RawIssue {
      key: string;
      rule: string;
      severity: Severity;
      type: IssueType;
      component: string;
      line?: number;
      message: string;
      effort?: string;
      tags?: string[];
      status: string;
      creationDate?: string;
      updateDate?: string;
    }

    const data = await this.requestJson<{ issues: RawIssue[] }>(`/api/issues/search?${params.toString()}`);

    return (data.issues ?? []).map((raw) => ({
      key: raw.key,
      rule: raw.rule,
      severity: raw.severity,
      type: raw.type,
      component: raw.component,
      filePath: normalizeComponentPath(raw.component, this.projectKey),
      line: raw.line,
      message: raw.message,
      effort: raw.effort,
      tags: raw.tags ?? [],
      status: raw.status,
      creationDate: raw.creationDate,
      updateDate: raw.updateDate,
      source: "sonarqube" as const
    }));
  }

  async getQualityGateStatus(): Promise<QualityGateResult> {
    if (!this.isConfigured()) {
      return {
        status: "UNCONFIGURED",
        projectKey: this.projectKey || "unconfigured",
        branch: this.branch,
        conditions: [],
        checkedAt: new Date().toISOString(),
        error: "Set SONAR_PROJECT_KEY and SONAR_TOKEN in .env to connect SonarQube Cloud."
      };
    }

    const params = new URLSearchParams({ projectKey: this.projectKey });
    if (this.branch) params.set("branch", this.branch);

    interface RawCondition {
      status: "OK" | "ERROR" | "WARN";
      metricKey: string;
      comparator: string;
      errorThreshold?: string;
      actualValue?: string;
    }

    try {
      const data = await this.requestJson<{
        projectStatus: {
          status: "OK" | "WARN" | "ERROR" | "NONE";
          conditions?: RawCondition[];
        };
      }>(`/api/qualitygates/project_status?${params.toString()}`);

      const conditions: QualityGateCondition[] = (data.projectStatus?.conditions ?? []).map((c) => ({
        status: c.status,
        metricKey: c.metricKey,
        comparator: c.comparator,
        errorThreshold: c.errorThreshold,
        actualValue: c.actualValue
      }));

      return {
        status: data.projectStatus?.status ?? "NONE",
        projectKey: this.projectKey,
        branch: this.branch,
        conditions,
        checkedAt: new Date().toISOString()
      };
    } catch (error) {
      return {
        status: "ERROR",
        projectKey: this.projectKey,
        branch: this.branch,
        conditions: [],
        checkedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async getProjectMeasures(
    metricKeys: string[] = ["bugs", "vulnerabilities", "code_smells", "coverage", "duplicated_lines_density"]
  ): Promise<Record<string, string>> {
    const params = new URLSearchParams({
      component: this.projectKey,
      metricKeys: metricKeys.join(",")
    });
    if (this.branch) params.set("branch", this.branch);

    const data = await this.requestJson<{
      component?: { measures?: { metric: string; value: string }[] };
    }>(`/api/measures/component?${params.toString()}`);

    const out: Record<string, string> = {};
    for (const m of data.component?.measures ?? []) {
      out[m.metric] = m.value;
    }
    return out;
  }
}
