import { resolve } from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const boolFromEnv = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return defaultValue;
      return ["1", "true", "yes", "on"].includes(v.toLowerCase());
    });

const intFromEnv = (defaultValue: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return defaultValue;
      const parsed = Number.parseInt(v, 10);
      return Number.isFinite(parsed) ? parsed : defaultValue;
    })
    .pipe(z.number().int().min(min).max(max));

const envSchema = z.object({
  DRIFTGUARD_ENV: z.string().default("development"),
  DRIFTGUARD_WORKSPACE: z.string().default("."),
  DRIFTGUARD_RUNS_DIR: z.string().default("runs"),
  DRIFTGUARD_REPORTS_DIR: z.string().default("reports"),
  DRIFTGUARD_STATE_DIR: z.string().default(".driftguard"),
  DRIFTGUARD_PORT: intFromEnv(4100, 1024, 65535),
  DRIFTGUARD_PROTECTED_BRANCHES: z.string().default("main,master,production"),

  DRIFTGUARD_NIGHT_SHIFT_HOURS: intFromEnv(6, 1, 72),
  DRIFTGUARD_CYCLE_INTERVAL_SECONDS: intFromEnv(300, 5, 3600),
  DRIFTGUARD_MAX_RETRIES: intFromEnv(3, 1, 10),
  DRIFTGUARD_RETRY_BACKOFF_MS: intFromEnv(2000, 50, 60000),
  DRIFTGUARD_COMMAND_TIMEOUT_MS: intFromEnv(180000, 5000, 900000),
  DRIFTGUARD_MAX_TASKS_PER_CYCLE: intFromEnv(3, 1, 20),
  DRIFTGUARD_ALLOW_AUTO_PR: boolFromEnv(false),
  DRIFTGUARD_REQUIRE_APPROVAL_FOR_HIGH_RISK: boolFromEnv(true),

  SONAR_HOST_URL: z.string().default("https://sonarcloud.io"),
  SONAR_ORGANIZATION: z.string().default(""),
  SONAR_PROJECT_KEY: z.string().default(""),
  SONAR_TOKEN: z.string().default(""),
  SONAR_BRANCH: z.string().default("main"),

  TIRION_BIN: z.string().default("tirion"),
  TIRION_TIMEOUT_SECONDS: intFromEnv(240, 15, 1800),
  TIRION_MODE: z.enum(["ask", "plan", "build", "orchestrate", "freehand"]).default("build"),
  TIRION_PERMISSION_MODE: z.enum(["fail-on-ask", "allow-and-record", "auto-approve-ask"]).default("allow-and-record"),
  TIRION_ENABLE_WRITES: boolFromEnv(false),

  OMEGA_LIVE_MODEL: z.string().default(""),
  OPENAI_API_KEY: z.string().default(""),
  ANTHROPIC_API_KEY: z.string().default(""),
  GEMINI_API_KEY: z.string().default(""),

  GITHUB_TOKEN: z.string().default(""),
  GITHUB_OWNER: z.string().default("mohan25355"),
  GITHUB_REPO: z.string().default("DRIFTGUARD-AI"),
  GITHUB_BASE_BRANCH: z.string().default("main"),

  DRIFTGUARD_OPENAPI_BASELINE: z.string().default("examples/openapi/baseline.yaml"),
  DRIFTGUARD_OPENAPI_CANDIDATE: z.string().default("examples/openapi/candidate.yaml"),
  DRIFTGUARD_CONSUMER_SCAN_DIR: z.string().default("src")
});

export interface DriftGuardConfig {
  env: string;
  workspaceRoot: string;
  runsDir: string;
  reportsDir: string;
  stateDir: string;
  port: number;
  protectedBranches: string[];
  nightShift: {
    targetHours: number;
    cycleIntervalSeconds: number;
    maxRetries: number;
    retryBackoffMs: number;
    commandTimeoutMs: number;
    maxTasksPerCycle: number;
    allowAutoPr: boolean;
    requireApprovalForHighRisk: boolean;
  };
  sonar: {
    hostUrl: string;
    organization: string;
    projectKey: string;
    token: string;
    branch: string;
    configured: boolean;
  };
  tirion: {
    bin: string;
    timeoutSeconds: number;
    mode: string;
    permissionMode: string;
    enableWrites: boolean;
  };
  omega: {
    liveModel: string;
    hasProviderKey: boolean;
  };
  github: {
    token: string;
    owner: string;
    repo: string;
    baseBranch: string;
    configured: boolean;
  };
  apiDrift: {
    baselinePath: string;
    candidatePath: string;
    consumerScanDir: string;
  };
}

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): DriftGuardConfig {
  const parsed = envSchema.parse(rawEnv);
  const workspaceRoot = resolve(parsed.DRIFTGUARD_WORKSPACE);
  let hostUrl = parsed.SONAR_HOST_URL;
  while (hostUrl.endsWith("/")) {
    hostUrl = hostUrl.slice(0, -1);
  }
  const protectedBranches = parsed.DRIFTGUARD_PROTECTED_BRANCHES.split(",")
    .map((b) => b.trim())
    .filter(Boolean);

  return {
    env: parsed.DRIFTGUARD_ENV,
    workspaceRoot,
    runsDir: resolve(workspaceRoot, parsed.DRIFTGUARD_RUNS_DIR),
    reportsDir: resolve(workspaceRoot, parsed.DRIFTGUARD_REPORTS_DIR),
    stateDir: resolve(workspaceRoot, parsed.DRIFTGUARD_STATE_DIR),
    port: parsed.DRIFTGUARD_PORT,
    protectedBranches,
    nightShift: {
      targetHours: parsed.DRIFTGUARD_NIGHT_SHIFT_HOURS,
      cycleIntervalSeconds: parsed.DRIFTGUARD_CYCLE_INTERVAL_SECONDS,
      maxRetries: parsed.DRIFTGUARD_MAX_RETRIES,
      retryBackoffMs: parsed.DRIFTGUARD_RETRY_BACKOFF_MS,
      commandTimeoutMs: parsed.DRIFTGUARD_COMMAND_TIMEOUT_MS,
      maxTasksPerCycle: parsed.DRIFTGUARD_MAX_TASKS_PER_CYCLE,
      allowAutoPr: parsed.DRIFTGUARD_ALLOW_AUTO_PR,
      requireApprovalForHighRisk: parsed.DRIFTGUARD_REQUIRE_APPROVAL_FOR_HIGH_RISK
    },
    sonar: {
      hostUrl,
      organization: parsed.SONAR_ORGANIZATION,
      projectKey: parsed.SONAR_PROJECT_KEY,
      token: parsed.SONAR_TOKEN,
      branch: parsed.SONAR_BRANCH,
      configured: Boolean(parsed.SONAR_PROJECT_KEY && parsed.SONAR_TOKEN)
    },
    tirion: {
      bin: parsed.TIRION_BIN,
      timeoutSeconds: parsed.TIRION_TIMEOUT_SECONDS,
      mode: parsed.TIRION_MODE,
      permissionMode: parsed.TIRION_PERMISSION_MODE,
      enableWrites: parsed.TIRION_ENABLE_WRITES
    },
    omega: {
      liveModel: parsed.OMEGA_LIVE_MODEL,
      hasProviderKey: Boolean(parsed.OPENAI_API_KEY || parsed.ANTHROPIC_API_KEY || parsed.GEMINI_API_KEY)
    },
    github: {
      token: parsed.GITHUB_TOKEN,
      owner: parsed.GITHUB_OWNER,
      repo: parsed.GITHUB_REPO,
      baseBranch: parsed.GITHUB_BASE_BRANCH,
      configured: Boolean(parsed.GITHUB_TOKEN && parsed.GITHUB_OWNER && parsed.GITHUB_REPO)
    },
    apiDrift: {
      baselinePath: resolve(workspaceRoot, parsed.DRIFTGUARD_OPENAPI_BASELINE),
      candidatePath: resolve(workspaceRoot, parsed.DRIFTGUARD_OPENAPI_CANDIDATE),
      consumerScanDir: resolve(workspaceRoot, parsed.DRIFTGUARD_CONSUMER_SCAN_DIR)
    }
  };
}

export function getPublicConfigSummary(config: DriftGuardConfig) {
  return {
    env: config.env,
    port: config.port,
    protectedBranches: config.protectedBranches,
    nightShift: config.nightShift,
    sonar: {
      hostUrl: config.sonar.hostUrl,
      organization: config.sonar.organization || null,
      projectKey: config.sonar.projectKey || null,
      branch: config.sonar.branch,
      configured: config.sonar.configured,
      hasToken: Boolean(config.sonar.token)
    },
    tirion: {
      bin: config.tirion.bin,
      timeoutSeconds: config.tirion.timeoutSeconds,
      mode: config.tirion.mode,
      permissionMode: config.tirion.permissionMode,
      enableWrites: config.tirion.enableWrites
    },
    omega: {
      liveModel: config.omega.liveModel || null,
      hasProviderKey: config.omega.hasProviderKey
    },
    github: {
      owner: config.github.owner,
      repo: config.github.repo,
      baseBranch: config.github.baseBranch,
      configured: config.github.configured,
      hasToken: Boolean(config.github.token)
    },
    apiDrift: config.apiDrift
  };
}
