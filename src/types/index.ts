export type Severity = "BLOCKER" | "CRITICAL" | "MAJOR" | "MINOR" | "INFO";
export type IssueType = "BUG" | "VULNERABILITY" | "CODE_SMELL" | "SECURITY_HOTSPOT" | "API_DRIFT";
export type RiskLevel = "safe" | "moderate" | "high";
export type AgentRole = "scout" | "engineer" | "guardian" | "system";
export type TaskStatus =
  | "pending"
  | "selected"
  | "repairing"
  | "verifying"
  | "verified"
  | "pr_created"
  | "awaiting_approval"
  | "retrying"
  | "blocked"
  | "failed"
  | "skipped";

export type QualityGateStatus = "OK" | "WARN" | "ERROR" | "NONE" | "UNCONFIGURED";

export interface SonarIssue {
  key: string;
  rule: string;
  severity: Severity;
  type: IssueType;
  component: string;
  filePath: string;
  line?: number;
  message: string;
  effort?: string;
  tags: string[];
  status: string;
  creationDate?: string;
  updateDate?: string;
  source: "sonarqube";
}

export interface QualityGateCondition {
  status: "OK" | "ERROR" | "WARN";
  metricKey: string;
  comparator: string;
  errorThreshold?: string;
  actualValue?: string;
}

export interface QualityGateResult {
  status: QualityGateStatus;
  projectKey: string;
  branch?: string;
  conditions: QualityGateCondition[];
  checkedAt: string;
  error?: string;
}

export interface PrioritizedCandidate {
  id: string;
  idempotencyKey: string;
  issue: SonarIssue;
  risk: RiskLevel;
  riskReasons: string[];
  safetyScore: number;
  impactScore: number;
  priorityScore: number;
  eligibleForAutoRepair: boolean;
  requiresHumanApproval: boolean;
  repeatedCount: number;
  relatedFiles: string[];
}

export type DriftChangeKind =
  | "endpoint_removed"
  | "method_removed"
  | "field_removed"
  | "field_type_changed"
  | "required_field_added"
  | "required_param_added"
  | "enum_value_removed"
  | "field_added"
  | "endpoint_added";

export interface ApiDriftChange {
  id: string;
  kind: DriftChangeKind;
  breaking: boolean;
  severity: "high" | "moderate" | "low";
  path: string;
  method?: string;
  schemaName?: string;
  field?: string;
  before?: unknown;
  after?: unknown;
  description: string;
}

export interface ConsumerImpact {
  changeId: string;
  filePath: string;
  line: number;
  match: string;
  reason: string;
}

export interface ApiDriftReport {
  generatedAt: string;
  baselinePath: string;
  candidatePath: string;
  baselineVersion?: string;
  candidateVersion?: string;
  totalChanges: number;
  breakingChanges: number;
  nonBreakingChanges: number;
  changes: ApiDriftChange[];
  consumers: ConsumerImpact[];
  generatedRegressionTestPath?: string;
}

export interface TirionExecutionResult {
  executed: boolean;
  command: string;
  args: string[];
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  changedFiles: string[];
  error?: string;
}

export interface CheckResult {
  name: string;
  command: string;
  passed: boolean;
  exitCode: number | null;
  durationMs: number;
  outputSnippet: string;
  skipped?: boolean;
  reason?: string;
}

export interface VerificationSummary {
  passed: boolean;
  checkedAt: string;
  checks: CheckResult[];
  qualityGate?: QualityGateResult;
  rejectionReasons: string[];
}

export interface PullRequestRecord {
  number: number;
  title: string;
  url: string;
  branch: string;
  baseBranch: string;
  state: "open" | "closed" | "merged";
  draft: boolean;
  taskId?: string;
  risk?: RiskLevel;
  validationPassed: boolean;
  requiresApproval: boolean;
  createdAt: string;
}

export interface TaskAttemptRecord {
  taskId: string;
  idempotencyKey: string;
  issueKey: string;
  rule: string;
  filePath: string;
  severity: Severity;
  type: IssueType;
  risk: RiskLevel;
  status: TaskStatus;
  attempts: number;
  branch?: string;
  changedFiles: string[];
  regressionTests: string[];
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  tirionResult?: {
    executed: boolean;
    exitCode: number | null;
    durationMs: number;
    timedOut: boolean;
    error?: string;
  };
  verification?: VerificationSummary;
  pullRequest?: PullRequestRecord;
  error?: string;
  blockedReason?: string;
}

export interface AuditEvent {
  timestamp: string;
  runId: string;
  cycle?: number;
  agent: AgentRole;
  stage: string;
  level: "info" | "warn" | "error";
  message: string;
  taskId?: string;
  idempotencyKey?: string;
  data?: Record<string, unknown>;
}

export interface CheckpointRecord {
  runId: string;
  workflowRunId: string;
  phase: string;
  superstep: number;
  completedNodeIds: string[];
  nextNodeIds: string[];
  savedAt: string;
  state: Record<string, unknown>;
}

export interface RecoveryEvent {
  timestamp: string;
  runId: string;
  previousCheckpointPhase: string;
  previousSuperstep: number;
  resumedFromNodeIds: string[];
  skippedCompletedNodeIds: string[];
  reason: string;
  verified: boolean;
}

export interface RunStateSnapshot {
  runId: string;
  mode: "single" | "night-shift" | "crash-test" | "scout";
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  status: "running" | "completed" | "paused" | "failed" | "stopped";
  currentAgent: AgentRole;
  currentStage: string;
  cycle: number;
  targetDurationMs: number;
  elapsedMs: number;
  issuesDetected: number;
  candidatesSelected: number;
  tasksAttempted: number;
  tasksVerified: number;
  tasksFailed: number;
  tasksBlocked: number;
  awaitingApproval: number;
  qualityGate: QualityGateResult;
  tasks: TaskAttemptRecord[];
  pullRequests: PullRequestRecord[];
  apiDrift?: ApiDriftReport;
  lastCheckpoint?: CheckpointRecord;
  recoveryHistory: RecoveryEvent[];
  estimatedCostUsd: number | null;
  costNote: string;
}

export interface MorningReport {
  generatedAt: string;
  runId: string;
  team: string;
  product: string;
  tagline: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  durationHuman: string;
  status: string;
  metrics: {
    issuesDetected: number;
    fixesAttempted: number;
    fixesVerified: number;
    failedTasks: number;
    blockedTasks: number;
    awaitingApproval: number;
    pullRequestsCreated: number;
    recoveryEvents: number;
  };
  qualityGate: QualityGateResult;
  completedTasks: TaskAttemptRecord[];
  blockedTasks: TaskAttemptRecord[];
  pendingApprovals: TaskAttemptRecord[];
  pullRequests: PullRequestRecord[];
  apiDriftSummary?: {
    totalChanges: number;
    breakingChanges: number;
    affectedConsumers: number;
  };
  estimatedCostUsd: number | null;
  costNote: string;
  evidenceLogPath: string;
  nextActions: string[];
}

export interface DoctorCheck {
  name: string;
  status: "ok" | "warn" | "missing";
  detail: string;
  requiredForSubmission: boolean;
}
