import { mkdirSync } from "node:fs";
import type { DriftGuardConfig } from "../config/env.js";
import { AuditLogger } from "../logging/audit-logger.js";
import { SonarQubeClient } from "../sonarqube/client.js";
import { TirionRunner } from "../tirion/runner.js";
import { GitHubClient } from "../github/client.js";
import { DurableStateStore } from "./state-store.js";
import { runOmegaAutonomousCycle } from "./workflow.js";
import { buildMorningReport, writeMorningReportFiles } from "../reporting/morning-report.js";
import type { RunStateSnapshot } from "../types/index.js";

export interface NightShiftOptions {
  config: DriftGuardConfig;
  mode: "single" | "night-shift";
  durationHours?: number;
  intervalSeconds?: number;
  maxCycles?: number;
  resumeExisting?: boolean;
  dryRun?: boolean;
  skipVerificationCommands?: boolean;
  signal?: AbortSignal;
}

function createInitialRunState(
  runId: string,
  mode: "single" | "night-shift",
  targetDurationMs: number,
  config: DriftGuardConfig
): RunStateSnapshot {
  const now = new Date().toISOString();
  return {
    runId,
    mode,
    startedAt: now,
    updatedAt: now,
    status: "running",
    currentAgent: "scout",
    currentStage: "initializing",
    cycle: 0,
    targetDurationMs,
    elapsedMs: 0,
    issuesDetected: 0,
    candidatesSelected: 0,
    tasksAttempted: 0,
    tasksVerified: 0,
    tasksFailed: 0,
    tasksBlocked: 0,
    awaitingApproval: 0,
    qualityGate: {
      status: config.sonar.configured ? "NONE" : "UNCONFIGURED",
      projectKey: config.sonar.projectKey || "unconfigured",
      branch: config.sonar.branch,
      conditions: [],
      checkedAt: now
    },
    tasks: [],
    pullRequests: [],
    recoveryHistory: [],
    estimatedCostUsd: null,
    costNote: config.omega.liveModel
      ? "Token-level billing depends on external provider dashboard."
      : "No paid cloud LLM API invoked by Omega runtime in deterministic local mode."
  };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      resolve();
    };
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function runDriftGuardSession(options: NightShiftOptions): Promise<RunStateSnapshot> {
  const { config } = options;
  mkdirSync(config.runsDir, { recursive: true });
  mkdirSync(config.reportsDir, { recursive: true });
  mkdirSync(config.stateDir, { recursive: true });

  const stateStore = new DurableStateStore(config.stateDir);
  const targetHours = options.durationHours ?? config.nightShift.targetHours;
  const intervalSeconds = options.intervalSeconds ?? config.nightShift.cycleIntervalSeconds;
  const targetDurationMs = options.mode === "night-shift" ? targetHours * 3600 * 1000 : 0;

  let runState: RunStateSnapshot;
  const existing = options.resumeExisting ? stateStore.readRunState() : null;
  if (existing && (existing.status === "running" || existing.status === "paused")) {
    runState = existing;
    runState.status = "running";
    const lastCp = stateStore.readCheckpoint();
    if (lastCp) {
      const recoveryEvent = {
        timestamp: new Date().toISOString(),
        runId: runState.runId,
        previousCheckpointPhase: lastCp.phase,
        previousSuperstep: lastCp.superstep,
        resumedFromNodeIds: lastCp.nextNodeIds,
        skippedCompletedNodeIds: lastCp.completedNodeIds,
        reason: "Resumed from durable state store checkpoint",
        verified: true
      };
      runState.recoveryHistory.push(recoveryEvent);
      stateStore.recordRecoveryEvent(recoveryEvent);
    }
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const runId = `${options.mode}-${stamp}`;
    runState = createInitialRunState(runId, options.mode, targetDurationMs, config);
  }

  const logger = new AuditLogger(config.runsDir, runState.runId);
  const sonarClient = new SonarQubeClient({
    hostUrl: config.sonar.hostUrl,
    organization: config.sonar.organization || undefined,
    projectKey: config.sonar.projectKey,
    token: config.sonar.token,
    branch: config.sonar.branch
  });
  const tirionRunner = new TirionRunner({
    bin: config.tirion.bin,
    workspaceRoot: config.workspaceRoot,
    timeoutSeconds: config.tirion.timeoutSeconds,
    mode: config.tirion.mode,
    permissionMode: config.tirion.permissionMode,
    enableWrites: config.tirion.enableWrites
  });
  const githubClient = new GitHubClient({
    token: config.github.token,
    owner: config.github.owner,
    repo: config.github.repo,
    baseBranch: config.github.baseBranch,
    protectedBranches: config.protectedBranches,
    workspaceRoot: config.workspaceRoot
  });

  stateStore.saveRunState(runState);
  logger.log({
    agent: "system",
    stage: existing ? "session_resumed" : "session_started",
    message: `DRIFTGUARD AI session ${runState.runId} started in '${options.mode}' mode.`,
    data: {
      targetDurationHours: targetHours,
      cycleIntervalSeconds: intervalSeconds,
      sonarConfigured: config.sonar.configured,
      tirionAvailable: tirionRunner.getStatus().available,
      githubConfigured: config.github.configured,
      dryRun: Boolean(options.dryRun)
    }
  });

  const startedEpochMs = Date.parse(runState.startedAt);
  const maxCycles = options.maxCycles ?? (options.mode === "single" ? 1 : Number.POSITIVE_INFINITY);

  while (!options.signal?.aborted && runState.cycle < maxCycles) {
    runState.cycle += 1;
    runState.elapsedMs = Math.max(0, Date.now() - startedEpochMs);
    runState.updatedAt = new Date().toISOString();
    stateStore.saveRunState(runState);

    let attempt = 0;
    let succeeded = false;
    while (attempt < config.nightShift.maxRetries && !succeeded && !options.signal?.aborted) {
      attempt += 1;
      try {
        await runOmegaAutonomousCycle({
          config,
          stateStore,
          logger,
          sonarClient,
          tirionRunner,
          githubClient,
          runState,
          dryRun: options.dryRun,
          skipVerificationCommands: options.skipVerificationCommands
        });
        succeeded = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.log({
          agent: "system",
          stage: "cycle_retry",
          cycle: runState.cycle,
          level: "error",
          message: `Cycle ${runState.cycle} attempt ${attempt}/${config.nightShift.maxRetries} failed: ${msg}`
        });
        if (attempt < config.nightShift.maxRetries) {
          const backoffMs = config.nightShift.retryBackoffMs * 2 ** (attempt - 1);
          await sleepWithAbort(backoffMs, options.signal);
        }
      }
    }

    runState.elapsedMs = Math.max(0, Date.now() - startedEpochMs);
    runState.updatedAt = new Date().toISOString();
    stateStore.saveRunState(runState);

    const interimReport = buildMorningReport(runState, logger.logPath);
    writeMorningReportFiles(config.reportsDir, interimReport);

    if (options.mode === "single") break;
    if (runState.cycle >= maxCycles) break;
    if (targetDurationMs > 0 && runState.elapsedMs >= targetDurationMs) break;

    logger.log({
      agent: "system",
      stage: "heartbeat_sleep",
      cycle: runState.cycle,
      message: `Waiting ${intervalSeconds}s before next autonomous cycle (elapsed ${Math.round(runState.elapsedMs / 1000)}s).`
    });
    await sleepWithAbort(intervalSeconds * 1000, options.signal);
  }

  runState.elapsedMs = Math.max(0, Date.now() - startedEpochMs);
  runState.status = options.signal?.aborted ? "stopped" : "completed";
  runState.currentStage = "completed";
  runState.finishedAt = new Date().toISOString();
  runState.updatedAt = runState.finishedAt;
  stateStore.saveRunState(runState);

  const finalReport = buildMorningReport(runState, logger.logPath);
  const paths = writeMorningReportFiles(config.reportsDir, finalReport);

  logger.log({
    agent: "system",
    stage: "session_completed",
    message: `Session ${runState.runId} finished with status '${runState.status}'. Morning report written to ${paths.markdownPath}.`,
    data: {
      elapsedMs: runState.elapsedMs,
      cyclesCompleted: runState.cycle,
      reportPath: paths.markdownPath
    }
  });

  return runState;
}
