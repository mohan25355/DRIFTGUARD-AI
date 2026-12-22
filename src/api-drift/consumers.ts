import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import type { ApiDriftChange, ConsumerImpact } from "../types/index.js";

const SCANNABLE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".java"]);
const IGNORED_DIRS = new Set(["node_modules", "dist", ".git", "coverage", ".driftguard", "runs", "reports"]);

function walkFiles(rootDir: string): string[] {
  if (!existsSync(rootDir)) return [];
  const results: string[] = [];
  const stack = [rootDir];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry)) continue;
      const fullPath = join(current, entry);
      let st;
      try {
        st = statSync(fullPath);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        stack.push(fullPath);
      } else if (st.isFile() && SCANNABLE_EXTENSIONS.has(extname(entry))) {
        results.push(fullPath);
      }
    }
  }

  return results;
}

export function normalizeApiPath(path: string): string {
  let normalized = "";
  let remaining = path;

  while (true) {
    const open = remaining.indexOf("{");
    if (open === -1) {
      normalized += remaining;
      break;
    }

    // Keep everything before the '{'.
    normalized += remaining.slice(0, open);

    const close = remaining.indexOf("}", open + 1);
    if (close === -1) {
      // No closing brace: keep the rest of the string as-is.
      normalized += remaining.slice(open);
      break;
    }

    // Skip the entire "{...}" segment.
    remaining = remaining.slice(close + 1);
  }

  let end = normalized.length;
  while (end > 0 && normalized[end - 1] === "/") {
    end -= 1;
  }
  return normalized.slice(0, end);
}

function buildNeedles(change: ApiDriftChange): { token: string; reason: string }[] {
  const needles: { token: string; reason: string }[] = [];

  if (change.kind === "endpoint_removed" || change.kind === "method_removed" || change.kind === "required_param_added") {
    const cleanPath = normalizeApiPath(change.path);
    if (cleanPath.length >= 3) {
      needles.push({
        token: cleanPath,
        reason: `References API path affected by ${change.kind}`
      });
    }
  }

  if (change.field && change.field.length >= 3) {
    needles.push({
      token: change.field,
      reason: `References field/parameter '${change.field}' impacted by ${change.kind}`
    });
  }

  return needles;
}

export function findAffectedConsumers(
  scanRoot: string,
  changes: ApiDriftChange[],
  workspaceRoot: string = scanRoot
): ConsumerImpact[] {
  const breaking = changes.filter((c) => c.breaking);
  if (breaking.length === 0) return [];

  const files = walkFiles(scanRoot);
  const impacts: ConsumerImpact[] = [];
  const seen = new Set<string>();

  for (const filePath of files) {
    const content = readFileSync(filePath, "utf8");
    const lines = content.split(/\r?\n/);
    const relPath = relative(workspaceRoot, filePath).replace(/\\/g, "/");

    for (const change of breaking) {
      const needles = buildNeedles(change);
      for (const needle of needles) {
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          if (!line.includes(needle.token)) continue;
          const dedupeKey = `${change.id}::${relPath}::${idx + 1}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          impacts.push({
            changeId: change.id,
            filePath: relPath,
            line: idx + 1,
            match: line.trim().slice(0, 140),
            reason: needle.reason
          });
          if (impacts.length >= 200) return impacts;
        }
      }
    }
  }

  return impacts;
}
