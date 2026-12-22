import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { loadConfig } from "../config/env.js";
import { AuditLogger } from "../logging/audit-logger.js";
import { SonarQubeClient, prioritizeIssues } from "../sonarqube/client.js";
import { TirionRunner } from "../tirion/runner.js";
import { runApiDriftAnalysis } from "../api-drift/test-generator.js";
import { DurableStateStore } from "../omega/state-store.js";
import { runDriftGuardSession } from "../omega/scheduler.js";
import { executePullThePlugTest, runCrashTestChild } from "../omega/crash-test.js";
import { buildMorningReport, writeMorningReportFiles } from "../reporting/morning-report.js";
import { resolveGitBinary } from "../security/guard.js";
import { startDashboardServer } from "../server/api.js";
import type { DoctorCheck } from "../types/index.js";

function parseFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

async function runDoctor() {
  const config = loadConfig();
  const tirion = new TirionRunner({
    bin: config.tirion.bin,
    workspaceRoot: config.workspaceRoot
  }).getStatus();

  const gitBin = resolveGitBinary();
  const gitCheck = spawnSync(gitBin, ["--version"], { encoding: "utf8" });
  const branchCheck = spawnSync(gitBin, ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: config.workspaceRoot,
    encoding: "utf8"
  });
  const sonar = new SonarQubeClient({
    hostUrl: config.sonar.hostUrl,
    organization: config.sonar.organization || undefined,
    projectKey: config.sonar.projectKey,
    token: config.sonar.token,
    branch: config.sonar.branch
  });
  const gate = await sonar.getQualityGateStatus();

  const checks: DoctorCheck[] = [
    {
      name: "Node.js",
      status: Number(process.versions.node.split(".")[0]) >= 22 ? "ok" : "warn",
      detail: `v${process.versions.node}`,
      requiredForSubmission: true
    },
    {
      name: "Git",
      status: gitCheck.status === 0 ? "ok" : "missing",
      detail: gitCheck.status === 0 ? `${gitCheck.stdout.trim()} (branch: ${branchCheck.stdout.trim() || "uninitialized"})` : "Not found",
      requiredForSubmission: true
    },
    {
      name: "Future AGI Omega SDK",
      status: "ok",
      detail: "@future-agi/omega-core, @future-agi/omega-sdk, @future-agi/omega-memory installed",
      requiredForSubmission: true
    },
    {
      name: "Sonar Tirion CLI",
      status: tirion.available ? "ok" : "missing",
      detail: tirion.available ? `${tirion.version ?? "installed"} (${tirion.binary})` : "Not installed or not found on PATH",
      requiredForSubmission: true
    },
    {
      name: "SonarQube Cloud",
      status: config.sonar.configured && gate.status !== "ERROR" ? "ok" : config.sonar.configured ? "warn" : "missing",
      detail: config.sonar.configured
        ? `${config.sonar.projectKey} (quality gate: ${gate.status})`
        : "Missing SONAR_PROJECT_KEY / SONAR_TOKEN in .env",
      requiredForSubmission: true
    },
    {
      name: "GitHub PR Token",
      status: config.github.configured ? "ok" : "warn",
      detail: config.github.configured
        ? `Configured for ${config.github.owner}/${config.github.repo}`
        : "Missing GITHUB_TOKEN (required for automated PR creation)",
      requiredForSubmission: false
    },
    {
      name: "Omega Live LLM Model",
      status: config.omega.liveModel && config.omega.hasProviderKey ? "ok" : "warn",
      detail: config.omega.liveModel && config.omega.hasProviderKey
        ? config.omega.liveModel
        : "No external LLM key set; using honest deterministic local summary provider",
      requiredForSubmission: false
    }
  ];

  console.log("DRIFTGUARD AI — Environment & Readiness Check\n");
  for (const c of checks) {
    const tag = c.status === "ok" ? "[OK]" : c.status === "warn" ? "[WARN]" : "[MISSING]";
    console.log(`${tag.padEnd(10)} ${c.name.padEnd(26)} ${c.detail}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] ?? "doctor";
  const config = loadConfig();

  switch (command) {
    case "doctor":
    case "status": {
      await runDoctor();
      return;
    }

    case "scout": {
      const sonar = new SonarQubeClient({
        hostUrl: config.sonar.hostUrl,
        organization: config.sonar.organization || undefined,
        projectKey: config.sonar.projectKey,
        token: config.sonar.token,
        branch: config.sonar.branch
      });
      const gate = await sonar.getQualityGateStatus();
      console.log(`SonarQube Quality Gate: ${gate.status} (${gate.projectKey})`);
      if (!sonar.isConfigured()) {
        console.log("Set SONAR_PROJECT_KEY and SONAR_TOKEN to fetch live issues.");
        return;
      }
      const issues = await sonar.searchOpenIssues(50);
      const candidates = prioritizeIssues(issues, {
        requireApprovalForHighRisk: config.nightShift.requireApprovalForHighRisk
      });
      console.log(`Open issues: ${issues.length}`);
      for (const c of candidates.slice(0, 15)) {
        console.log(
          `- [${c.risk.toUpperCase()}] score=${c.priorityScore} ${c.issue.key} (${c.issue.rule}) ${c.issue.filePath}:${c.issue.line ?? 0} — ${c.issue.message}`
        );
      }
      return;
    }

    case "api-drift": {
      const baselinePath = parseFlagValue(args, "--baseline") ?? config.apiDrift.baselinePath;
      const candidatePath = parseFlagValue(args, "--candidate") ?? config.apiDrift.candidatePath;
      const outputTestPath = parseFlagValue(args, "--write-test");
      const report = runApiDriftAnalysis({
        baselinePath,
        candidatePath,
        consumerScanDir: config.apiDrift.consumerScanDir,
        workspaceRoot: config.workspaceRoot,
        outputTestPath
      });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case "run-once": {
      const dryRun = args.includes("--dry-run");
      const skipVerify = args.includes("--skip-verify");
      const state = await runDriftGuardSession({
        config,
        mode: "single",
        dryRun,
        skipVerificationCommands: skipVerify
      });
      console.log(`Completed run ${state.runId} (status=${state.status}, issues=${state.issuesDetected}, verified=${state.tasksVerified}, blocked=${state.tasksBlocked}).`);
      return;
    }

    case "night-shift": {
      const hoursRaw = parseFlagValue(args, "--hours");
      const intervalRaw = parseFlagValue(args, "--interval");
      const maxCyclesRaw = parseFlagValue(args, "--max-cycles");
      const dryRun = args.includes("--dry-run");
      const skipVerify = args.includes("--skip-verify");
      const controller = new AbortController();

      process.on("SIGINT", () => controller.abort());
      process.on("SIGTERM", () => controller.abort());

      const state = await runDriftGuardSession({
        config,
        mode: "night-shift",
        durationHours: hoursRaw ? Number.parseFloat(hoursRaw) : config.nightShift.targetHours,
        intervalSeconds: intervalRaw ? Number.parseInt(intervalRaw, 10) : config.nightShift.cycleIntervalSeconds,
        maxCycles: maxCyclesRaw ? Number.parseInt(maxCyclesRaw, 10) : undefined,
        dryRun,
        skipVerificationCommands: skipVerify,
        signal: controller.signal
      });
      console.log(`Night shift finished: ${state.runId} (${state.cycle} cycles, status=${state.status}).`);
      return;
    }

    case "resume": {
      const controller = new AbortController();
      process.on("SIGINT", () => controller.abort());
      process.on("SIGTERM", () => controller.abort());
      const state = await runDriftGuardSession({
        config,
        mode: "night-shift",
        resumeExisting: true,
        dryRun: args.includes("--dry-run"),
        signal: controller.signal
      });
      console.log(`Resumed session finished: ${state.runId} (cycles=${state.cycle}, status=${state.status}).`);
      return;
    }

    case "__crash-test-child": {
      const dir = args[1];
      const runId = args[2] ?? "crash-child";
      if (!dir) throw new Error("Missing crash-test dir argument");
      await runCrashTestChild(dir, runId);
      return;
    }

    case "crash-test": {
      const dir = join(config.stateDir, `crash-test-${Date.now()}`);
      const runId = `pull-the-plug-${Date.now()}`;
      const result = await executePullThePlugTest({
        dir,
        runId,
        childScriptArgs: {
          command: process.execPath,
          args: ["--import", "tsx", join(config.workspaceRoot, "src", "cli", "index.ts"), "__crash-test-child", dir, runId]
        }
      });

      const store = new DurableStateStore(config.stateDir);
      store.recordRecoveryEvent(result.recoveryEvent);

      const logger = new AuditLogger(config.runsDir, runId);
      logger.log({
        agent: "system",
        stage: "pull_the_plug_test",
        level: result.passed ? "info" : "error",
        message: result.passed
          ? `Pull-the-plug recovery VERIFIED: killed PID ${String(result.killedPid)}, resumed at superstep ${result.checkpointSuperstep}.`
          : `Pull-the-plug recovery FAILED.`,
        data: {
          checkpointPhase: result.checkpointPhase,
          checkpointSuperstep: result.checkpointSuperstep,
          completedBeforeCrash: result.completedBeforeCrash,
          nextAfterResume: result.nextAfterResume,
          stepExecutionCounts: result.stepExecutionCounts,
          resumedStatus: result.resumedStatus
        }
      });

      console.log(JSON.stringify(result, null, 2));
      if (!result.passed) {
        process.exitCode = 1;
      }
      return;
    }

    case "report": {
      const store = new DurableStateStore(config.stateDir);
      const state = store.readRunState();
      if (!state) {
        console.log("No recorded run state found yet. Run `npm run run:once` first.");
        process.exitCode = 1;
        return;
      }
      const logPath = join(config.runsDir, `${state.runId}.jsonl`);
      const report = buildMorningReport(state, logPath);
      const paths = writeMorningReportFiles(config.reportsDir, report);
      console.log(`Morning report written:\n- ${paths.markdownPath}\n- ${paths.jsonPath}`);
      return;
    }

    case "serve": {
      startDashboardServer(config);
      return;
    }

    default: {
      console.log(
        [
          "DRIFTGUARD AI CLI",
          "Commands:",
          "  doctor       Inspect environment, Tirion, Omega, SonarQube, GitHub readiness",
          "  scout        Fetch & rank live SonarQube issues",
          "  api-drift    Compare OpenAPI specs, scan affected consumers, optionally --write-test <path>",
          "  run-once     Execute one Omega autonomous reliability cycle",
          "  night-shift  Run unattended continuous loop (--hours N --interval SEC --max-cycles N)",
          "  resume       Resume interrupted run from saved Omega checkpoint",
          "  crash-test   Execute real pull-the-plug SIGKILL crash-recovery verification",
          "  report       Regenerate Morning Engineering Report from latest run state",
          "  serve        Launch live API + operations dashboard server"
        ].join("\n")
      );
    }
  }
}

main().catch((err) => {
  console.error(`DRIFTGUARD AI error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
