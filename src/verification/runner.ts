import { spawnSync } from "node:child_process";
import type { CheckResult, QualityGateResult, VerificationSummary } from "../types/index.js";
import { assertAllowedCheckCommand, clampTimeoutMs } from "../security/guard.js";
import type { SonarQubeClient } from "../sonarqube/client.js";

export interface VerificationOptions {
  workspaceRoot: string;
  commands?: string[];
  timeoutMs?: number;
  sonarClient?: SonarQubeClient;
  enforceQualityGate?: boolean;
}

const DEFAULT_COMMANDS = [
  "npm run typecheck",
  "npm run lint",
  "npm run build",
  "npm test",
  "git diff --check"
];

export function runAllowlistedCommand(
  command: string,
  workspaceRoot: string,
  timeoutMs: number
): CheckResult {
  assertAllowedCheckCommand(command);
  const boundedTimeout = clampTimeoutMs(timeoutMs, 600_000);
  const started = Date.now();
  const isWin = process.platform === "win32";
  const parts = command.trim().split(/\s+/);
  const exe = isWin && parts[0] === "npm" ? "npm.cmd" : parts[0];
  const args = parts.slice(1);

  const result = spawnSync(exe, args, {
    cwd: workspaceRoot,
    encoding: "utf8",
    timeout: boundedTimeout,
    shell: isWin
  });

  const combined = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
  return {
    name: command,
    command,
    passed: result.status === 0,
    exitCode: result.status,
    durationMs: Date.now() - started,
    outputSnippet: combined.slice(-1200)
  };
}

export async function runGuardianVerification(options: VerificationOptions): Promise<VerificationSummary> {
  const commands = options.commands ?? DEFAULT_COMMANDS;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const checks: CheckResult[] = [];
  const rejectionReasons: string[] = [];

  for (const cmd of commands) {
    const res = runAllowlistedCommand(cmd, options.workspaceRoot, timeoutMs);
    checks.push(res);
    if (!res.passed) {
      rejectionReasons.push(`Check failed: ${cmd} (exit ${String(res.exitCode)})`);
    }
  }

  let qualityGate: QualityGateResult | undefined;
  if (options.sonarClient) {
    qualityGate = await options.sonarClient.getQualityGateStatus();
    if (options.enforceQualityGate && qualityGate.status !== "OK") {
      rejectionReasons.push(`SonarQube Quality Gate status is ${qualityGate.status}`);
    }
  }

  return {
    passed: rejectionReasons.length === 0,
    checkedAt: new Date().toISOString(),
    checks,
    qualityGate,
    rejectionReasons
  };
}
