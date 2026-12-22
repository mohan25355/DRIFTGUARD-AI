export interface OverviewResponse {
  integrations: {
    tirion: { available: boolean; binary: string | null; version: string | null; writesEnabled: boolean };
    sonarqube: { configured: boolean; hostUrl: string; projectKey: string | null; branch: string };
    omega: { package: string; liveModel: string | null; hasProviderKey: boolean };
    github: { configured: boolean; owner: string; repo: string; branch: string };
  };
  runState: {
    runId: string;
    mode: string;
    startedAt: string;
    updatedAt: string;
    status: string;
    currentAgent: string;
    currentStage: string;
    cycle: number;
    elapsedMs: number;
    issuesDetected: number;
    candidatesSelected: number;
    tasksAttempted: number;
    tasksVerified: number;
    tasksFailed: number;
    tasksBlocked: number;
    awaitingApproval: number;
    tasks: TaskItem[];
    recoveryHistory: RecoveryItem[];
  } | null;
  qualityGate: {
    status: string;
    projectKey: string;
    branch?: string;
    checkedAt: string;
    error?: string;
    conditions?: { status: string; metricKey: string; comparator: string; errorThreshold?: string; actualValue?: string }[];
  };
  totalLogFiles: number;
  latestLogRunId: string | null;
}

export interface TaskItem {
  taskId: string;
  issueKey: string;
  rule: string;
  filePath: string;
  severity: string;
  type: string;
  risk: string;
  status: string;
  attempts: number;
  branch?: string;
  blockedReason?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface AuditEvent {
  timestamp: string;
  runId: string;
  cycle?: number;
  agent: string;
  stage: string;
  level: "info" | "warn" | "error";
  message: string;
  taskId?: string;
}

export interface LogsResponse {
  runs: string[];
  selectedRunId: string | null;
  events: AuditEvent[];
}

export interface SonarResponse {
  configured: boolean;
  qualityGate: OverviewResponse["qualityGate"];
  issues: {
    key: string;
    rule: string;
    severity: string;
    type: string;
    filePath: string;
    line?: number;
    message: string;
    status: string;
  }[];
  severityCounts: Record<string, number>;
  measures: Record<string, string>;
  repairHistory: TaskItem[];
  error: string | null;
}

export interface ApiDriftResponse {
  ok: boolean;
  error?: string;
  report?: {
    generatedAt: string;
    baselineVersion?: string;
    candidateVersion?: string;
    totalChanges: number;
    breakingChanges: number;
    nonBreakingChanges: number;
    changes: {
      id: string;
      kind: string;
      breaking: boolean;
      severity: string;
      path: string;
      method?: string;
      field?: string;
      description: string;
    }[];
    consumers: {
      changeId: string;
      filePath: string;
      line: number;
      match: string;
      reason: string;
    }[];
  };
}

export interface RecoveryItem {
  timestamp: string;
  runId: string;
  previousCheckpointPhase: string;
  previousSuperstep: number;
  resumedFromNodeIds: string[];
  skippedCompletedNodeIds: string[];
  reason: string;
  verified: boolean;
}

export interface RecoveryResponse {
  lastCheckpoint: {
    runId: string;
    workflowRunId: string;
    phase: string;
    superstep: number;
    completedNodeIds: string[];
    nextNodeIds: string[];
    savedAt: string;
  } | null;
  checkpointHistory: {
    savedAt: string;
    runId: string;
    phase: string;
    superstep: number;
    completedNodeIds: string[];
    nextNodeIds: string[];
  }[];
  recoveryHistory: RecoveryItem[];
  completedKeysCount: number;
}

export interface PullRequestsResponse {
  configured: boolean;
  repo: string;
  remotePullRequests: {
    number: number;
    title: string;
    url: string;
    branch: string;
    baseBranch: string;
    state: string;
    draft: boolean;
    createdAt: string;
  }[];
  sessionPullRequests: {
    number: number;
    title: string;
    url: string;
    branch: string;
    baseBranch: string;
    state: string;
    draft: boolean;
    validationPassed: boolean;
    requiresApproval: boolean;
    createdAt: string;
  }[];
  pendingApprovals: TaskItem[];
  error: string | null;
}

export interface ReportResponse {
  exists: boolean;
  markdown: string | null;
  report: {
    generatedAt: string;
    runId: string;
    durationHuman: string;
    status: string;
    metrics: Record<string, number>;
    nextActions: string[];
    evidenceLogPath: string;
    estimatedCostUsd: number | null;
    costNote: string;
  } | null;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${url}`);
  }
  return (await res.json()) as T;
}

export const api = {
  overview: () => fetchJson<OverviewResponse>("/api/overview"),
  logs: (runId?: string) => fetchJson<LogsResponse>(runId ? `/api/logs?runId=${encodeURIComponent(runId)}` : "/api/logs"),
  sonarqube: () => fetchJson<SonarResponse>("/api/sonarqube"),
  apiDrift: () => fetchJson<ApiDriftResponse>("/api/api-drift"),
  recovery: () => fetchJson<RecoveryResponse>("/api/recovery"),
  pullRequests: () => fetchJson<PullRequestsResponse>("/api/pull-requests"),
  report: () => fetchJson<ReportResponse>("/api/report")
};

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}
