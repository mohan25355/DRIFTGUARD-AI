import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AuditLogger, readAuditLog, redactSecrets } from "../src/logging/audit-logger.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("AuditLogger", () => {
  it("redacts tokens and sensitive keys from structured JSONL events", () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-audit-"));
    tempDirs.push(dir);
    const logger = new AuditLogger(dir, "run-1");

    const fakeToken = `${"ghp"}_1234567890abcdefghijklmnop`;
    const fakeSonar = `${"squ"}_1234567890abcdefghijklmnop`;
    logger.log({
      agent: "scout",
      stage: "fetch",
      message: `Auth with ${fakeToken} and ${fakeSonar}`,
      data: {
        apiKey: "should-be-hidden",
        nested: { token: "also-hidden", note: "safe value" }
      }
    });

    const events = logger.readEvents();
    expect(events).toHaveLength(1);
    expect(events[0].message).not.toContain(fakeToken);
    expect(events[0].message).not.toContain(fakeSonar);
    expect(events[0].message).toContain("[REDACTED]");
    expect(events[0].data).toEqual({
      apiKey: "[REDACTED]",
      nested: { token: "[REDACTED]", note: "safe value" }
    });
    expect(redactSecrets("Bearer abcdefghijklmnopqrstuvwxyz12345")).toBe("[REDACTED]");
  });

  it("ignores a truncated trailing line after a hard kill", () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-audit-"));
    tempDirs.push(dir);
    const logger = new AuditLogger(dir, "run-crash");
    logger.log({ agent: "system", stage: "start", message: "ok" });
    appendFileSync(logger.logPath, '{"timestamp":"2026-12-22T00:00:00Z","partial', "utf8");

    const events = readAuditLog(logger.logPath);
    expect(events).toHaveLength(1);
    expect(events[0].stage).toBe("start");
  });
});
