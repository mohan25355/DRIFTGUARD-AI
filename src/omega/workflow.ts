import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";
import type { DriftGuardConfig } from "../config/env.js";
import { AuditLogger } from "../logging/audit-logger.js";
import { SonarQubeClient, prioritizeIssues } from "../sonarqube/client.js";
import { runApiDriftAnalysis } from "../api-drift/test-generator.js";
import { TirionRunner } from "../tirion/runner.js";
import { GitHubClient } from "../github/client.js";
import { runGuardianVerification } from "../verification/runner.js";
import { DurableStateStore } from "./state-store.js";
import { createOmegaModelProvider } from "./provider.js";
import type {
  ApiDriftReport,
  PrioritizedCandidate,
  QualityGateResult,
  RunStateSnapshot,
  SonarIssue,
  TaskAttemptRecord
} from "../types/index.js";

export interface CycleContext {
  config: DriftGuardConfig;
  stateStore: DurableStateStore;
  logger: AuditLogger;
  sonarClient: SonarQubeClient;
  tirionRunner: TirionRunner;
  githubClient: GitHubClient;
  runState: RunStateSnapshot;
  dryRun?: boolean;
  skipVerificationCommands?: boolean;
}

export interface CycleResult {
  workflowRunId: string;
  status: string;
  issuesDetected: number;
  selectedCandidates: number;
  tasksProcessed: number;
  output: unknown;
}

export function buildCycleWorkflow(modelId: string) {
  const handoverAgent = {
    id: "guardian-handover",
    name: "Guardian Handover Synthesizer",
    instructions:
      "Summarize the autonomous software reliability cycle using only the verified tool outputs provided. Never invent metrics.",
    model: modelId,
    tools: [] as string[]
  };

  const defined = defineWorkflow({
    id: "driftguard-autonomous-cycle",
    name: "DRIFTGUARD AI Autonomous Reliability Cycle",
    steps: [
      inputStep(),
      toolStep("scout_collect", "scout_collect", {
        arguments: {
          runId: "{{input.runId}}",
          cycle: "{{input.cycle}}"
        },
        retry: { maxAttempts: 3, backoffMs: 500 }
      }),
      toolStep("scout_api_drift", "scout_api_drift", {
        arguments: {
          runId: "{{input.runId}}",
          cycle: "{{input.cycle}}"
        }
      }),
      toolStep("engineer_repair", "engineer_repair", {
        arguments: {
          runId: "{{input.runId}}",
          cycle: "{{input.cycle}}",
          maxTasks: "{{input.maxTasks}}"
        }
      }),
      toolStep("guardian_verify", "guardian_verify", {
        arguments: {
          runId: "{{input.runId}}",
          cycle: "{{input.cycle}}"
        }
      }),
      agentStep("handover_summary", handoverAgent, {
        input:
          "Cycle {{input.cycle}} for run {{input.runId}} finished. Scout issues={{nodes.scout_collect.content.issueCount}}, " +
          "candidates={{nodes.scout_collect.content.eligibleCount}}, API breaking drift={{nodes.scout_api_drift.content.breakingChanges}}, " +
          "Engineer attempted={{nodes.engineer_repair.content.attempted}}, Guardian gate={{nodes.guardian_verify.content.qualityGateStatus}}, " +
          "verified={{nodes.guardian_verify.content.verified}}, blocked={{nodes.guardian_verify.content.blocked}}."
      }),
      outputStep("final", { inputFrom: "nodes.handover_summary.content" })
    ]
  });

  return { workflow: defined.workflow, handoverAgent };
}

function registerDriftGuardTools(ctx: CycleContext, toolRegistry: ToolRegistry) {
  let latestIssues: SonarIssue[] = [];
  let latestCandidates: PrioritizedCandidate[] = [];
  let latestDrift: ApiDriftReport | undefined;
  let cycleTasks: TaskAttemptRecord[] = [];

  const scoutCollect = tool({
    name: "scout_collect",
    description: "Scout Agent: retrieve real SonarQube issues, quality gate status, and rank repair candidates.",
    inputSchema: { runId: "string", cycle: "number" },
    execute: async ({ cycle }: { runId: string; cycle: number }) => {
      ctx.runState.currentAgent = "scout";
      ctx.runState.currentStage = "scout_collect";
      ctx.runState.updatedAt = new Date().toISOString();

      ctx.logger.log({
        agent: "scout",
        stage: "scout_collect",
        cycle,
        message: "Fetching live SonarQube status and open issues."
      });

      const qualityGate: QualityGateResult = await ctx.sonarClient.getQualityGateStatus();
      ctx.runState.qualityGate = qualityGate;

      if (ctx.sonarClient.isConfigured()) {
        try {
          latestIssues = await ctx.sonarClient.searchOpenIssues(50);
          ctx.logger.log({
            agent: "scout",
            stage: "sonar_issues_fetched",
            cycle,
            message: `Retrieved ${latestIssues.length} open SonarQube issue(s).`,
            data: { qualityGateStatus: qualityGate.status, projectKey: qualityGate.projectKey }
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          ctx.logger.log({
            agent: "scout",
            stage: "sonar_issues_error",
            cycle,
            level: "warn",
            message: `Failed to fetch SonarQube issues: ${msg}`
          });
          latestIssues = [];
        }
      } else {
        latestIssues = [];
        ctx.logger.log({
          agent: "scout",
          stage: "sonar_unconfigured",
          cycle,
          level: "warn",
          message: "SonarQube Cloud credentials not configured; zero live issues fetched."
        });
      }

      const completedKeys = ctx.stateStore.readCompletedKeys();
      latestCandidates = prioritizeIssues(latestIssues, {
        requireApprovalForHighRisk: ctx.config.nightShift.requireApprovalForHighRisk,
        completedKeys
      });

      const eligible = latestCandidates.filter((c) => c.eligibleForAutoRepair);
      const awaiting = latestCandidates.filter((c) => c.requiresHumanApproval);

      ctx.runState.issuesDetected = latestIssues.length;
      ctx.runState.candidatesSelected = eligible.length;
      ctx.runState.awaitingApproval = awaiting.length;
      ctx.stateStore.saveRunState(ctx.runState);

      return {
        issueCount: latestIssues.length,
        eligibleCount: eligible.length,
        awaitingApprovalCount: awaiting.length,
        qualityGateStatus: qualityGate.status
      };
    }
  });

  const scoutApiDrift = tool({
    name: "scout_api_drift",
    description: "Scout Agent: compare OpenAPI specifications, detect breaking drift, and scan affected consumers.",
    inputSchema: { runId: "string", cycle: "number" },
    execute: async ({ cycle }: { runId: string; cycle: number }) => {
      ctx.runState.currentAgent = "scout";
      ctx.runState.currentStage = "scout_api_drift";

      try {
        latestDrift = runApiDriftAnalysis({
          baselinePath: ctx.config.apiDrift.baselinePath,
          candidatePath: ctx.config.apiDrift.candidatePath,
          consumerScanDir: ctx.config.apiDrift.consumerScanDir,
          workspaceRoot: ctx.config.workspaceRoot
        });
        ctx.runState.apiDrift = latestDrift;
        ctx.stateStore.saveRunState(ctx.runState);

        ctx.logger.log({
          agent: "scout",
          stage: "api_drift_analyzed",
          cycle,
          message: `OpenAPI diff complete: ${latestDrift.totalChanges} change(s), ${latestDrift.breakingChanges} breaking, ${latestDrift.consumers.length} consumer match(es).`,
          data: {
            baselineVersion: latestDrift.baselineVersion,
            candidateVersion: latestDrift.candidateVersion,
            breakingChanges: latestDrift.breakingChanges
          }
        });

        return {
          totalChanges: latestDrift.totalChanges,
          breakingChanges: latestDrift.breakingChanges,
          affectedConsumers: latestDrift.consumers.length
        } as Record<string, string | number>;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.log({
          agent: "scout",
          stage: "api_drift_error",
          cycle,
          level: "warn",
          message: `API drift check skipped/failed: ${msg}`
        });
        return { totalChanges: 0, breakingChanges: 0, affectedConsumers: 0, error: msg } as Record<string, string | number>;
      }
    }
  });

  const engineerRepair = tool({
    name: "engineer_repair",
    description: "Engineer Agent: delegate prioritized code repairs to Sonar Tirion on an isolated branch.",
    inputSchema: { runId: "string", cycle: "number", maxTasks: "number" },
    execute: async ({ cycle, maxTasks }: { runId: string; cycle: number; maxTasks: number }) => {
      ctx.runState.currentAgent = "engineer";
      ctx.runState.currentStage = "engineer_repair";
      cycleTasks = [];

      const highRisk = latestCandidates.filter((c) => c.requiresHumanApproval);
      for (const candidate of highRisk) {
        if (!ctx.runState.tasks.some((t) => t.idempotencyKey === candidate.idempotencyKey)) {
          const escalation: TaskAttemptRecord = {
            taskId: candidate.id,
            idempotencyKey: candidate.idempotencyKey,
            issueKey: candidate.issue.key,
            rule: candidate.issue.rule,
            filePath: candidate.issue.filePath,
            severity: candidate.issue.severity,
            type: candidate.issue.type,
            risk: candidate.risk,
            status: "awaiting_approval",
            attempts: 0,
            changedFiles: [],
            regressionTests: [],
            startedAt: new Date().toISOString(),
            blockedReason: candidate.riskReasons.join("; ")
          };
          ctx.runState.tasks.push(escalation);
          ctx.logger.log({
            agent: "engineer",
            stage: "task_escalated",
            cycle,
            taskId: candidate.id,
            idempotencyKey: candidate.idempotencyKey,
            level: "warn",
            message: `High-risk issue ${candidate.issue.key} escalated for human approval.`
          });
        }
      }

      const eligible = latestCandidates.filter((c) => c.eligibleForAutoRepair).slice(0, maxTasks);
      const tirionStatus = ctx.tirionRunner.getStatus();

      for (const candidate of eligible) {
        const started = Date.now();
        const startedAt = new Date().toISOString();
        const branch = ctx.githubClient.buildRepairBranchName(candidate.issue.key, candidate.issue.rule);

        const task: TaskAttemptRecord = {
          taskId: candidate.id,
          idempotencyKey: candidate.idempotencyKey,
          issueKey: candidate.issue.key,
          rule: candidate.issue.rule,
          filePath: candidate.issue.filePath,
          severity: candidate.issue.severity,
          type: candidate.issue.type,
          risk: candidate.risk,
          status: "repairing",
          attempts: 1,
          branch,
          changedFiles: [],
          regressionTests: [],
          startedAt
        };

        if (ctx.dryRun || !tirionStatus.available) {
          task.status = "blocked";
          task.blockedReason = ctx.dryRun
            ? "Dry-run mode active: no code modifications executed."
            : "Tirion CLI is not installed or unavailable; cannot perform real code repair.";
          task.finishedAt = new Date().toISOString();
          task.durationMs = Date.now() - started;
          ctx.runState.tasksBlocked += 1;
        } else {
          ctx.runState.tasksAttempted += 1;
          try {
            if (ctx.config.tirion.enableWrites) {
              ctx.githubClient.ensureIsolatedBranch(branch);
            }
            const res = await ctx.tirionRunner.repairCandidate(candidate, branch);
            task.tirionResult = {
              executed: res.executed,
              exitCode: res.exitCode,
              durationMs: res.durationMs,
              timedOut: res.timedOut,
              error: res.error
            };
            task.changedFiles = res.changedFiles;
            if (!res.executed || res.exitCode !== 0 || res.timedOut) {
              task.status = "blocked";
              task.error = res.error;
              task.blockedReason = res.error ?? "Tirion did not complete cleanly";
              ctx.runState.tasksBlocked += 1;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            task.status = "failed";
            task.error = msg;
            task.blockedReason = msg;
            ctx.runState.tasksFailed += 1;
          }
          task.finishedAt = new Date().toISOString();
          task.durationMs = Date.now() - started;
        }

        ctx.logger.log({
          agent: "engineer",
          stage: task.status === "repairing" ? "tirion_repair_completed" : "tirion_repair_blocked",
          cycle,
          taskId: task.taskId,
          idempotencyKey: task.idempotencyKey,
          level: task.status === "repairing" ? "info" : "warn",
          message: `Task ${task.issueKey} (${task.rule}) status=${task.status}`,
          data: { changedFiles: task.changedFiles, reason: task.blockedReason }
        });

        cycleTasks.push(task);
        ctx.runState.tasks.push(task);
      }

      ctx.runState.updatedAt = new Date().toISOString();
      ctx.stateStore.saveRunState(ctx.runState);

      return {
        attempted: cycleTasks.length,
        tirionAvailable: tirionStatus.available,
        tirionVersion: tirionStatus.version ?? "not-installed",
        escalatedHighRisk: highRisk.length
      };
    }
  });

  const guardianVerify = tool({
    name: "guardian_verify",
    description: "Guardian Agent: verify builds/tests/static checks, enforce SonarQube Quality Gate, and gate PR creation.",
    inputSchema: { runId: "string", cycle: "number" },
    execute: async ({ cycle }: { runId: string; cycle: number }) => {
      ctx.runState.currentAgent = "guardian";
      ctx.runState.currentStage = "guardian_verify";

      let verified = 0;
      let blocked = 0;

      const latestGate = await ctx.sonarClient.getQualityGateStatus();
      ctx.runState.qualityGate = latestGate;

      if (!ctx.skipVerificationCommands) {
        const verification = await runGuardianVerification({
          workspaceRoot: ctx.config.workspaceRoot,
          timeoutMs: ctx.config.nightShift.commandTimeoutMs,
          sonarClient: ctx.sonarClient,
          enforceQualityGate: ctx.sonarClient.isConfigured()
        });

        ctx.logger.log({
          agent: "guardian",
          stage: "workspace_verification",
          cycle,
          level: verification.passed ? "info" : "warn",
          message: verification.passed
            ? `All ${verification.checks.length} Guardian verification checks passed.`
            : `Guardian verification failed: ${verification.rejectionReasons.join("; ")}`,
          data: {
            passed: verification.passed,
            qualityGate: latestGate.status,
            checks: verification.checks.map((c) => ({ name: c.name, passed: c.passed, durationMs: c.durationMs }))
          }
        });

        for (const task of cycleTasks) {
          if (task.status !== "repairing") {
            blocked += 1;
            continue;
          }
          task.verification = verification;
          if (!verification.passed) {
            task.status = "blocked";
            task.blockedReason = verification.rejectionReasons.join("; ");
            ctx.runState.tasksBlocked += 1;
            blocked += 1;
            continue;
          }

          if (ctx.config.nightShift.allowAutoPr && ctx.githubClient.isConfigured() && task.branch) {
            try {
              const pr = await ctx.githubClient.createPullRequest({
                branch: task.branch,
                title: `[DRIFTGUARD] Fix ${task.rule} (${task.issueKey})`,
                body: `Automated verified repair for SonarQube issue \`${task.issueKey}\` (\`${task.rule}\`).`,
                taskId: task.taskId,
                risk: task.risk,
                validationPassed: true,
                requiresApproval: task.risk !== "safe"
              });
              task.pullRequest = pr;
              task.status = "pr_created";
              ctx.runState.pullRequests.push(pr);
            } catch (err) {
              task.status = "verified";
              task.error = err instanceof Error ? err.message : String(err);
            }
          } else {
            task.status = "verified";
          }

          ctx.stateStore.markKeyCompleted(task.idempotencyKey);
          ctx.runState.tasksVerified += 1;
          verified += 1;
        }
      } else {
        blocked = cycleTasks.filter((t) => t.status === "blocked" || t.status === "failed").length;
      }

      ctx.runState.updatedAt = new Date().toISOString();
      ctx.stateStore.saveRunState(ctx.runState);

      return {
        qualityGateStatus: latestGate.status,
        verified,
        blocked
      };
    }
  });

  toolRegistry.register(scoutCollect);
  toolRegistry.register(scoutApiDrift);
  toolRegistry.register(engineerRepair);
  toolRegistry.register(guardianVerify);
}

export async function runOmegaAutonomousCycle(ctx: CycleContext): Promise<CycleResult> {
  const providerBinding = createOmegaModelProvider(ctx.config);
  const tools = new ToolRegistry();
  registerDriftGuardTools(ctx, tools);

  const { workflow, handoverAgent } = buildCycleWorkflow(providerBinding.modelId);
  const runtime = new OmegaRuntime({
    tools,
    providers: providerBinding.registry
  });

  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [handoverAgent],
    onEvent: (event) => {
      if (event.kind !== "workflow.checkpointed" || !event.checkpoint) return;
      const cp = event.checkpoint as unknown as {
        phase?: string;
        superstep?: number;
        completedNodeIds?: string[];
        nextNodeIds?: string[];
      };
      const record = {
        runId: ctx.runState.runId,
        workflowRunId: event.workflowRunId ?? "unknown",
        phase: cp.phase ?? "unknown",
        superstep: cp.superstep ?? 0,
        completedNodeIds: cp.completedNodeIds ?? [],
        nextNodeIds: cp.nextNodeIds ?? [],
        savedAt: new Date().toISOString(),
        state: event.checkpoint as unknown as Record<string, unknown>
      };
      ctx.stateStore.saveCheckpoint(record);
      ctx.runState.lastCheckpoint = record;
      ctx.runState.updatedAt = record.savedAt;
      ctx.stateStore.saveRunState(ctx.runState);
      ctx.logger.log({
        agent: "system",
        stage: "omega_checkpoint_saved",
        cycle: ctx.runState.cycle,
        message: `Checkpoint saved at superstep ${record.superstep} (${record.phase}).`,
        data: {
          completedNodeIds: record.completedNodeIds,
          nextNodeIds: record.nextNodeIds
        }
      });
    }
  });

  const workflowResult = await runner.run(workflow, {
    input: {
      runId: ctx.runState.runId,
      cycle: ctx.runState.cycle,
      maxTasks: ctx.config.nightShift.maxTasksPerCycle
    }
  });

  ctx.logger.log({
    agent: "system",
    stage: "omega_cycle_finished",
    cycle: ctx.runState.cycle,
    message: `Omega workflow finished with status '${workflowResult.status}'.`,
    data: {
      modelProvider: providerBinding.providerNote,
      isLiveLlm: providerBinding.isLiveLlm
    }
  });

  return {
    workflowRunId: workflowResult.workflowId ?? ctx.runState.runId,
    status: workflowResult.status,
    issuesDetected: ctx.runState.issuesDetected,
    selectedCandidates: ctx.runState.candidatesSelected,
    tasksProcessed: ctx.runState.tasksAttempted,
    output: workflowResult.output
  };
}
