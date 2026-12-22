import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";

const FIXED_GIT_PATHS =
  process.platform === "win32"
    ? [
        "C:\\Program Files\\Git\\cmd\\git.exe",
        "C:\\Program Files\\Git\\bin\\git.exe",
        "C:\\Program Files (x86)\\Git\\cmd\\git.exe"
      ]
    : ["/usr/bin/git", "/usr/local/bin/git", "/opt/homebrew/bin/git"];

export function resolveGitBinary(): string {
  for (const candidate of FIXED_GIT_PATHS) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return "git";
}

export class SecurityViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityViolationError";
  }
}

const ALLOWED_CHECK_COMMANDS = new Set([
  "npm run typecheck",
  "npm run lint",
  "npm run build",
  "npm test",
  "npm run test:coverage",
  "git diff --check",
  "git status --short"
]);

export function resolveInsideWorkspace(workspaceRoot: string, targetPath: string): string {
  if (!targetPath || targetPath.includes("\0")) {
    throw new SecurityViolationError("Invalid target path");
  }
  const root = resolve(workspaceRoot);
  const candidate = isAbsolute(targetPath) ? resolve(targetPath) : resolve(root, targetPath);
  const rel = relative(root, candidate);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new SecurityViolationError(`Path escapes workspace boundary: ${targetPath}`);
  }
  return candidate;
}

export function assertBranchNotProtected(branch: string, protectedBranches: string[]): void {
  const normalized = branch.trim().toLowerCase();
  if (!normalized) {
    throw new SecurityViolationError("Branch name cannot be empty");
  }
  for (const protectedName of protectedBranches) {
    if (normalized === protectedName.trim().toLowerCase()) {
      throw new SecurityViolationError(`Direct modification of protected branch '${branch}' is forbidden`);
    }
  }
}

export function assertAllowedCheckCommand(command: string): void {
  const normalized = command.trim().replace(/\s+/g, " ");
  if (!ALLOWED_CHECK_COMMANDS.has(normalized)) {
    throw new SecurityViolationError(`Command is not in the security allowlist: ${command}`);
  }
}

export function isValidBranchName(branch: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9/_-]{1,120}$/.test(branch) && !branch.includes("..");
}

export function sanitizeTaskSlug(input: string): string {
  let slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

  // Strip leading/trailing dashes without using regex alternation/backtracking.
  while (slug.startsWith("-")) {
    slug = slug.slice(1);
  }
  while (slug.endsWith("-")) {
    slug = slug.slice(0, -1);
  }

  slug = slug.slice(0, 48);
  return slug || "task";
}

export function createIdempotencyKey(parts: string[]): string {
  const digest = createHash("sha256").update(parts.join("::")).digest("hex");
  return `dg-${digest.slice(0, 16)}`;
}

export function assertSafeRelativeFilePaths(workspaceRoot: string, paths: string[]): string[] {
  return paths.map((p) => {
    const abs = resolveInsideWorkspace(workspaceRoot, p);
    if (/[\\/]\.env($|\.)/i.test(abs) || /[\\/]\.git[\\/]/i.test(abs)) {
      throw new SecurityViolationError(`Modification of sensitive path is forbidden: ${p}`);
    }
    return abs;
  });
}

export function clampTimeoutMs(requestedMs: number, maxMs = 900_000): number {
  if (!Number.isFinite(requestedMs) || requestedMs <= 0) {
    return 30_000;
  }
  return Math.min(Math.max(Math.trunc(requestedMs), 1_000), maxMs);
}
