import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import express from "express";
import cors from "cors";
import { getPublicConfigSummary, type DriftGuardConfig } from "../config/env.js";
import { DurableStateStore } from "../omega/state-store.js";
import { listRunLogs, readAuditLog } from "../logging/audit-logger.js";
import { SonarQubeClient } from "../sonarqube/client.js";
import { TirionRunner } from "../tirion/runner.js";
import { GitHubClient } from "../github/client.js";
import { runApiDriftAnalysis } from "../api-drift/test-generator.js";
import type { MorningReport, SonarIssue } from "../types/index.js";

export function createApiApp(config: DriftGuardConfig) {
  const app = express();
  const allowedOrigins = new Set([
    `http://127.0.0.1:${config.port}`,
    `http://localhost:${config.port}`,
    "http://127.0.0.1:5173",
    "http://localhost:5173"
  ]);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ["GET"]
    })
  );
  app.use(express.json());

  const stateStore = new DurableStateStore(config.stateDir);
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

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "DRIFTGUARD AI",
      team: "EAGLES EYE",
      timestamp: new Date().toISOString()
    });
  });

  app.get("/api/overview", async (_req, res) => {
    const runState = stateStore.readRunState();
    const tirion = tirionRunner.getStatus();
    const logs = listRunLogs(config.runsDir);
    const qualityGate = runState?.qualityGate ?? (await sonarClient.getQualityGateStatus());

    res.json({
      config: getPublicConfigSummary(config),
      integrations: {
        tirion,
        sonarqube: {
          configured: config.sonar.configured,
          hostUrl: config.sonar.hostUrl,
          projectKey: config.sonar.projectKey || null,
          branch: config.sonar.branch
        },
        omega: {
          package: "@future-agi/omega-core",
          liveModel: config.omega.liveModel || null,
          hasProviderKey: config.omega.hasProviderKey
        },
        github: {
          configured: config.github.configured,
          owner: config.github.owner,
          repo: config.github.repo,
          branch: githubClient.getCurrentBranch()
        }
      },
      runState,
      qualityGate,
      totalLogFiles: logs.length,
      latestLogRunId: logs[0]?.runId ?? null
    });
  });

  app.get("/api/logs", (req, res) => {
    const runId = typeof req.query.runId === "string" ? req.query.runId : undefined;
    const limitParam = typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 200;
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 1000) : 200;
    const files = listRunLogs(config.runsDir);
    const chosen = runId ? files.find((f) => f.runId === runId) : files[0];

    res.json({
      runs: files.map((f) => f.runId),
      selectedRunId: chosen?.runId ?? null,
      events: chosen ? readAuditLog(chosen.path, limit) : []
    });
  });

  app.get("/api/sonarqube", async (_req, res) => {
    const qualityGate = await sonarClient.getQualityGateStatus();
    let issues: SonarIssue[] = [];
    let measures: Record<string, string> = {};
    let error: string | null = null;

    if (sonarClient.isConfigured()) {
      try {
        issues = await sonarClient.searchOpenIssues(100);
        measures = await sonarClient.getProjectMeasures();
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    }

    const severityCounts: Record<string, number> = {
      BLOCKER: 0,
      CRITICAL: 0,
      MAJOR: 0,
      MINOR: 0,
      INFO: 0
    };
    for (const issue of issues) {
      severityCounts[issue.severity] = (severityCounts[issue.severity] ?? 0) + 1;
    }

    res.json({
      configured: sonarClient.isConfigured(),
      qualityGate,
      issues,
      severityCounts,
      measures,
      repairHistory: stateStore.readRunState()?.tasks ?? [],
      error
    });
  });

  app.get("/api/api-drift", (_req, res) => {
    try {
      const report = runApiDriftAnalysis({
        baselinePath: config.apiDrift.baselinePath,
        candidatePath: config.apiDrift.candidatePath,
        consumerScanDir: config.apiDrift.consumerScanDir,
        workspaceRoot: config.workspaceRoot
      });
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  });

  app.get("/api/recovery", (_req, res) => {
    res.json({
      lastCheckpoint: stateStore.readCheckpoint(),
      checkpointHistory: stateStore.readCheckpointHistory(100),
      recoveryHistory: stateStore.readRecoveryHistory(50),
      completedKeysCount: stateStore.readCompletedKeys().size
    });
  });

  app.get("/api/pull-requests", async (_req, res) => {
    let remotePrs: unknown[] = [];
    let error: string | null = null;
    try {
      remotePrs = await githubClient.listPullRequests("all");
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    const runState = stateStore.readRunState();
    res.json({
      configured: config.github.configured,
      repo: `${config.github.owner}/${config.github.repo}`,
      remotePullRequests: remotePrs,
      sessionPullRequests: runState?.pullRequests ?? [],
      pendingApprovals: (runState?.tasks ?? []).filter((t) => t.status === "awaiting_approval"),
      error
    });
  });

  app.get("/api/report", (_req, res) => {
    const latestJson = join(config.reportsDir, "latest.json");
    const latestMd = join(config.reportsDir, "latest.md");
    if (!existsSync(latestJson)) {
      res.json({ exists: false, report: null, markdown: null });
      return;
    }
    const report = JSON.parse(readFileSync(latestJson, "utf8")) as MorningReport;
    const markdown = existsSync(latestMd) ? readFileSync(latestMd, "utf8") : null;
    res.json({ exists: true, report, markdown });
  });

  // Serve built dashboard static assets if present
  const dashboardDist = resolve(config.workspaceRoot, "dashboard", "dist");
  if (existsSync(dashboardDist)) {
    app.use(express.static(dashboardDist));
    app.use((req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(join(dashboardDist, "index.html"));
    });
  }

  return app;
}

export function startDashboardServer(config: DriftGuardConfig) {
  const app = createApiApp(config);
  return app.listen(config.port, "127.0.0.1", () => {
    console.log(`DRIFTGUARD AI API & Dashboard running at http://127.0.0.1:${config.port}`);
  });
}
