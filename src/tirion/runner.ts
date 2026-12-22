import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { PrioritizedCandidate, TirionExecutionResult } from "../types/index.js";
import { clampTimeoutMs, resolveGitBinary } from "../security/guard.js";

export interface TirionRunnerOptions {
  bin?: string;
  workspaceRoot: string;
  timeoutSeconds?: number;
  mode?: string;
  permissionMode?: string;
  enableWrites?: boolean;
}

export function resolveTirionBinary(configuredBin = "tirion"): string | null {
  const isExplicitPath = Boolean(
    configuredBin && configuredBin !== "tirion" && (configuredBin.includes("/") || configuredBin.includes("\\") || configuredBin.includes(":"))
  );
  if (isExplicitPath) {
    return existsSync(configuredBin) ? configuredBin : null;
  }

  const probe = spawnSync(configuredBin || "tirion", ["--version"], {
    encoding: "utf8",
    timeout: 5_000,
    shell: process.platform === "win32"
  });
  if (probe.status === 0) {
    return configuredBin || "tirion";
  }

  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const winDefault = join(process.env.LOCALAPPDATA, "Programs", "tirion", "tirion.exe");
    if (existsSync(winDefault)) {
      return winDefault;
    }
  } else if (process.env.HOME) {
    const unixCandidates = [
      join(process.env.HOME, ".local", "bin", "tirion"),
      "/usr/local/bin/tirion"
    ];
    for (const candidate of unixCandidates) {
      if (existsSync(candidate)) return candidate;
    }
  }

  return null;
}

export function getTirionVersion(configuredBin = "tirion"): string | null {
  const bin = resolveTirionBinary(configuredBin);
  if (!bin) return null;
  const result = spawnSync(bin, ["--version"], {
    encoding: "utf8",
    timeout: 5_000,
    shell: false
  });
  if (result.status !== 0) return null;
  return (result.stdout || result.stderr).trim().split(/\r?\n/)[0] || "installed";
}

export function parsePorcelainChangedFiles(stdout: string): string[] {
  if (!stdout) return [];
  return stdout
    .split(/\r?\n/)
    .filter((line) => line.length >= 4 && line.trim().length > 0)
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
}

function getChangedFiles(workspaceRoot: string): string[] {
  const res = spawnSync(resolveGitBinary(), ["status", "--porcelain"], {
    cwd: workspaceRoot,
    encoding: "utf8",
    timeout: 10_000
  });
  if (res.status !== 0 || !res.stdout) return [];
  return parsePorcelainChangedFiles(res.stdout);
}

export function buildRepairPrompt(candidate: PrioritizedCandidate, branch: string): string {
  const { issue } = candidate;
  const location = issue.line ? `${issue.filePath}:${issue.line}` : issue.filePath;
  return [
    `DRIFTGUARD AI Autonomous Repair Task`,
    `Working branch: ${branch} (never switch to or modify main/master).`,
    `Issue key: ${issue.key}`,
    `SonarQube rule: ${issue.rule}`,
    `Severity: ${issue.severity} | Type: ${issue.type} | Risk: ${candidate.risk}`,
    `Location: ${location}`,
    `Message: ${issue.message}`,
    ``,
    `Instructions:`,
    `1. Inspect ${issue.filePath} and any directly related test file.`,
    `2. Apply ONLY the minimal safe repair that resolves rule ${issue.rule} without changing unrelated behavior.`,
    `3. Do NOT run full npm test suites inside the shell sandbox; Guardian runs full typecheck/lint/build/tests externally after you finish.`,
    `4. Do not commit secrets, modify .env, run git commit/push, or touch protected branches.`,
    `5. Summarize the exact files changed and reasoning.`
  ].join("\n");
}

export class TirionRunner {
  private readonly configuredBin: string;
  private readonly workspaceRoot: string;
  private readonly timeoutSeconds: number;
  private readonly mode: string;
  private readonly permissionMode: string;
  private readonly enableWrites: boolean;

  constructor(options: TirionRunnerOptions) {
    this.configuredBin = options.bin ?? "tirion";
    this.workspaceRoot = options.workspaceRoot;
    this.timeoutSeconds = options.timeoutSeconds ?? 240;
    this.mode = options.mode ?? "code";
    this.permissionMode = options.permissionMode ?? "fail-on-ask";
    this.enableWrites = options.enableWrites ?? false;
  }

  getBinaryPath(): string | null {
    return resolveTirionBinary(this.configuredBin);
  }

  getStatus(): { available: boolean; binary: string | null; version: string | null; writesEnabled: boolean } {
    const binary = this.getBinaryPath();
    return {
      available: Boolean(binary),
      binary,
      version: binary ? getTirionVersion(binary) : null,
      writesEnabled: this.enableWrites
    };
  }

  async runPrompt(
    prompt: string,
    options: { readOnly?: boolean; timeoutSeconds?: number } = {}
  ): Promise<TirionExecutionResult> {
    const binary = this.getBinaryPath();
    const timeoutSec = Math.max(15, Math.min(options.timeoutSeconds ?? this.timeoutSeconds, 1800));
    const timeoutMs = clampTimeoutMs(timeoutSec * 1000 + 15_000, 1_830_000);
    const effectiveMode = options.readOnly || !this.enableWrites ? "ask" : this.mode;
    const args = [
      "--prompt",
      prompt,
      "--cd",
      this.workspaceRoot,
      "--mode",
      effectiveMode,
      ...(effectiveMode === "build" ? ["--access", "workspace"] : []),
      "--timeout",
      String(timeoutSec),
      "--prompt-permission-mode",
      this.permissionMode
    ];

    if (!binary) {
      return {
        executed: false,
        command: this.configuredBin,
        args,
        exitCode: null,
        signal: null,
        durationMs: 0,
        stdout: "",
        stderr: "",
        timedOut: false,
        changedFiles: [],
        error: "Tirion CLI is not installed or not found on PATH."
      };
    }

    const beforeFiles = new Set(getChangedFiles(this.workspaceRoot));
    const started = Date.now();

    return new Promise<TirionExecutionResult>((resolveResult) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;

      const child = spawn(binary, args, {
        cwd: this.workspaceRoot,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"]
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        setTimeout(() => {
          if (child.exitCode === null) child.kill("SIGKILL");
        }, 5_000).unref();
      }, timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        if (stdout.length > 64_000) stdout = stdout.slice(-64_000);
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
        if (stderr.length > 64_000) stderr = stderr.slice(-64_000);
      });

      child.on("error", (err) => {
        clearTimeout(timer);
        resolveResult({
          executed: false,
          command: binary,
          args,
          exitCode: null,
          signal: null,
          durationMs: Date.now() - started,
          stdout,
          stderr,
          timedOut,
          changedFiles: [],
          error: err.message
        });
      });

      child.on("close", (code, signal) => {
        clearTimeout(timer);
        const afterFiles = getChangedFiles(this.workspaceRoot);
        const newlyChanged = afterFiles.filter((f) => !beforeFiles.has(f));
        resolveResult({
          executed: true,
          command: binary,
          args,
          exitCode: code,
          signal: signal ?? null,
          durationMs: Date.now() - started,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          timedOut,
          changedFiles: newlyChanged,
          error:
            timedOut
              ? `Tirion timed out after ${timeoutSec}s`
              : code !== 0
                ? stderr.trim().split(/\r?\n/).slice(-3).join(" | ") || `Tirion exited with code ${String(code)}`
                : undefined
        });
      });
    });
  }

  async repairCandidate(candidate: PrioritizedCandidate, branch: string): Promise<TirionExecutionResult> {
    const prompt = buildRepairPrompt(candidate, branch);
    return this.runPrompt(prompt, { readOnly: !this.enableWrites });
  }
}
