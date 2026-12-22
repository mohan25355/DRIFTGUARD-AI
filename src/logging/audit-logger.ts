import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AgentRole, AuditEvent } from "../types/index.js";

const SECRET_PATTERNS: RegExp[] = [
  /(ghp_[A-Za-z0-9]{20,})/g,
  /(github_pat_[A-Za-z0-9_]{20,})/g,
  /(squ_[A-Za-z0-9]{20,})/g,
  /(sqp_[A-Za-z0-9]{20,})/g,
  /(sqa_[A-Za-z0-9]{20,})/g,
  /(sk-[A-Za-z0-9_-]{20,})/g,
  /(AIza[0-9A-Za-z_-]{30,})/g,
  /(Bearer\s+[A-Za-z0-9._-]{20,})/gi
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }
  return out;
}

export function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return redactSecrets(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (/(token|secret|password|api[-_]?key|authorization|credential)/i.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = sanitizeValue(val);
      }
    }
    return clean;
  }
  return value;
}

export class AuditLogger {
  readonly runId: string;
  readonly logPath: string;
  private readonly dir: string;

  constructor(runsDir: string, runId: string) {
    this.dir = runsDir;
    this.runId = runId;
    mkdirSync(this.dir, { recursive: true });
    this.logPath = join(this.dir, `${runId}.jsonl`);
  }

  log(entry: {
    agent: AgentRole;
    stage: string;
    message: string;
    level?: "info" | "warn" | "error";
    cycle?: number;
    taskId?: string;
    idempotencyKey?: string;
    data?: Record<string, unknown>;
  }): AuditEvent {
    const event: AuditEvent = {
      timestamp: new Date().toISOString(),
      runId: this.runId,
      cycle: entry.cycle,
      agent: entry.agent,
      stage: entry.stage,
      level: entry.level ?? "info",
      message: redactSecrets(entry.message),
      taskId: entry.taskId,
      idempotencyKey: entry.idempotencyKey,
      data: entry.data ? (sanitizeValue(entry.data) as Record<string, unknown>) : undefined
    };

    appendFileSync(this.logPath, `${JSON.stringify(event)}\n`, "utf8");
    return event;
  }

  readEvents(limit = 500): AuditEvent[] {
    return readAuditLog(this.logPath, limit);
  }
}

export function readAuditLog(filePath: string, limit = 500): AuditEvent[] {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const sliced = limit > 0 && lines.length > limit ? lines.slice(-limit) : lines;
  const events: AuditEvent[] = [];
  for (const line of sliced) {
    try {
      events.push(JSON.parse(line) as AuditEvent);
    } catch {
      // Ignore malformed trailing line if a process was hard-killed mid-write
    }
  }
  return events;
}

export function listRunLogs(runsDir: string): { runId: string; path: string }[] {
  if (!existsSync(runsDir)) return [];
  return readdirSync(runsDir)
    .filter((f) => f.endsWith(".jsonl"))
    .map((f) => {
      const fullPath = join(runsDir, f);
      let mtimeMs = 0;
      try {
        mtimeMs = statSync(fullPath).mtimeMs;
      } catch {
        mtimeMs = 0;
      }
      return {
        runId: f.slice(0, -6),
        path: fullPath,
        mtimeMs
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.runId.localeCompare(a.runId))
    .map(({ runId, path }) => ({ runId, path }));
}
