import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MorningReport, RunStateSnapshot } from "../types/index.js";

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

export function buildMorningReport(
  state: RunStateSnapshot,
  evidenceLogPath: string
): MorningReport {
  const startedMs = Date.parse(state.startedAt);
  const endedIso = state.finishedAt ?? state.updatedAt ?? new Date().toISOString();
  const endedMs = Date.parse(endedIso);
  const durationMs = Number.isFinite(endedMs - startedMs) ? Math.max(0, endedMs - startedMs) : state.elapsedMs;

  const completedTasks = state.tasks.filter(
    (t) => t.status === "verified" || t.status === "pr_created"
  );
  const blockedTasks = state.tasks.filter(
    (t) => t.status === "blocked" || t.status === "failed"
  );
  const pendingApprovals = state.tasks.filter(
    (t) => t.status === "awaiting_approval"
  );

  const nextActions: string[] = [];
  if (state.qualityGate.status === "UNCONFIGURED") {
    nextActions.push("Configure SONAR_PROJECT_KEY, SONAR_ORGANIZATION, and SONAR_TOKEN to enable live SonarQube Cloud analysis.");
  } else if (state.qualityGate.status === "ERROR") {
    nextActions.push(`Resolve SonarQube Quality Gate failure (${state.qualityGate.status}) before merging pending pull requests.`);
  }
  if (pendingApprovals.length > 0) {
    nextActions.push(`Review ${pendingApprovals.length} high-risk task(s) awaiting human approval.`);
  }
  if (blockedTasks.length > 0) {
    nextActions.push(`Inspect ${blockedTasks.length} blocked/failed task(s) in the evidence log and decide whether to retry or fix manually.`);
  }
  if (state.apiDrift && state.apiDrift.breakingChanges > 0) {
    nextActions.push(
      `Review ${state.apiDrift.breakingChanges} breaking OpenAPI drift change(s) affecting ${state.apiDrift.consumers.length} consumer location(s).`
    );
  }
  if (state.pullRequests.length > 0) {
    nextActions.push(`Review and approve ${state.pullRequests.length} verified GitHub pull request(s).`);
  }
  if (nextActions.length === 0) {
    nextActions.push("No urgent follow-ups required. Keep monitoring SonarQube Cloud on main.");
  }

  return {
    generatedAt: new Date().toISOString(),
    runId: state.runId,
    team: "EAGLES EYE (MOHANASUNDARAM B, SELVADHARSHINI K)",
    product: "DRIFTGUARD AI",
    tagline: "Your code works while you sleep. We make sure it still works when you wake up.",
    startedAt: state.startedAt,
    endedAt: endedIso,
    durationMs,
    durationHuman: formatDuration(durationMs),
    status: state.status,
    metrics: {
      issuesDetected: state.issuesDetected,
      fixesAttempted: state.tasksAttempted,
      fixesVerified: state.tasksVerified,
      failedTasks: state.tasksFailed,
      blockedTasks: state.tasksBlocked,
      awaitingApproval: state.awaitingApproval,
      pullRequestsCreated: state.pullRequests.length,
      recoveryEvents: state.recoveryHistory.length
    },
    qualityGate: state.qualityGate,
    completedTasks,
    blockedTasks,
    pendingApprovals,
    pullRequests: state.pullRequests,
    apiDriftSummary: state.apiDrift
      ? {
          totalChanges: state.apiDrift.totalChanges,
          breakingChanges: state.apiDrift.breakingChanges,
          affectedConsumers: state.apiDrift.consumers.length
        }
      : undefined,
    estimatedCostUsd: state.estimatedCostUsd,
    costNote: state.costNote,
    evidenceLogPath,
    nextActions
  };
}

export function renderMorningReportMarkdown(report: MorningReport): string {
  const lines: string[] = [
    `# DRIFTGUARD AI — Morning Engineering Report`,
    ``,
    `> "${report.tagline}"`,
    ``,
    `- **Team:** ${report.team}`,
    `- **Run ID:** \`${report.runId}\``,
    `- **Status:** \`${report.status}\``,
    `- **Started:** ${report.startedAt}`,
    `- **Ended:** ${report.endedAt}`,
    `- **Duration:** ${report.durationHuman}`,
    `- **Evidence Log:** \`${report.evidenceLogPath}\``,
    `- **Estimated Cost:** ${report.estimatedCostUsd !== null ? `$${report.estimatedCostUsd.toFixed(4)}` : "Not measured"} (${report.costNote})`,
    ``,
    `## Summary Metrics`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Issues Detected | ${report.metrics.issuesDetected} |`,
    `| Fixes Attempted | ${report.metrics.fixesAttempted} |`,
    `| Fixes Verified | ${report.metrics.fixesVerified} |`,
    `| Failed Tasks | ${report.metrics.failedTasks} |`,
    `| Blocked Tasks | ${report.metrics.blockedTasks} |`,
    `| Pending Human Approval | ${report.metrics.awaitingApproval} |`,
    `| Pull Requests Created | ${report.metrics.pullRequestsCreated} |`,
    `| Recovery Events | ${report.metrics.recoveryEvents} |`,
    ``,
    `## SonarQube Quality Gate`,
    ``,
    `- **Project:** \`${report.qualityGate.projectKey}\``,
    `- **Status:** \`${report.qualityGate.status}\``,
    `- **Checked At:** ${report.qualityGate.checkedAt}`
  ];

  if (report.qualityGate.error) {
    lines.push(`- **Note:** ${report.qualityGate.error}`);
  }

  if (report.apiDriftSummary) {
    lines.push(
      ``,
      `## API Compatibility Drift`,
      ``,
      `- **Total Changes:** ${report.apiDriftSummary.totalChanges}`,
      `- **Breaking Changes:** ${report.apiDriftSummary.breakingChanges}`,
      `- **Affected Consumer Locations:** ${report.apiDriftSummary.affectedConsumers}`
    );
  }

  lines.push(``, `## Verified / Completed Repairs`, ``);
  if (report.completedTasks.length === 0) {
    lines.push(`_No repairs verified in this run._`);
  } else {
    for (const task of report.completedTasks) {
      lines.push(
        `- **${task.issueKey}** (\`${task.rule}\`, ${task.severity}, risk: \`${task.risk}\`) — \`${task.filePath}\` — status: \`${task.status}\`${task.pullRequest ? ` — PR #${task.pullRequest.number}` : ""}`
      );
    }
  }

  lines.push(``, `## Blocked & Failed Tasks`, ``);
  if (report.blockedTasks.length === 0) {
    lines.push(`_No blocked or failed tasks._`);
  } else {
    for (const task of report.blockedTasks) {
      lines.push(
        `- **${task.issueKey}** (\`${task.rule}\`, \`${task.status}\`) — \`${task.filePath}\` — ${task.blockedReason ?? task.error ?? "No reason recorded"}`
      );
    }
  }

  lines.push(``, `## Pending Human Approvals`, ``);
  if (report.pendingApprovals.length === 0) {
    lines.push(`_None._`);
  } else {
    for (const task of report.pendingApprovals) {
      lines.push(
        `- **${task.issueKey}** (\`${task.rule}\`, high-risk) — \`${task.filePath}\` — ${task.blockedReason ?? "Escalated by Guardian risk policy"}`
      );
    }
  }

  lines.push(``, `## Next Actions`, ``);
  for (const action of report.nextActions) {
    lines.push(`1. ${action}`);
  }

  return `${lines.join("\n")}\n`;
}

export function writeMorningReportFiles(
  reportsDir: string,
  report: MorningReport
): { jsonPath: string; markdownPath: string; latestJsonPath: string; latestMarkdownPath: string } {
  mkdirSync(reportsDir, { recursive: true });
  const jsonPath = join(reportsDir, `morning-report-${report.runId}.json`);
  const markdownPath = join(reportsDir, `morning-report-${report.runId}.md`);
  const latestJsonPath = join(reportsDir, "latest.json");
  const latestMarkdownPath = join(reportsDir, "latest.md");

  const md = renderMorningReportMarkdown(report);
  const json = JSON.stringify(report, null, 2);

  writeFileSync(jsonPath, json, "utf8");
  writeFileSync(markdownPath, md, "utf8");
  writeFileSync(latestJsonPath, json, "utf8");
  writeFileSync(latestMarkdownPath, md, "utf8");

  return { jsonPath, markdownPath, latestJsonPath, latestMarkdownPath };
}
