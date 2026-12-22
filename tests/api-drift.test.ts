import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { compareOpenApiSpecs, loadOpenApiFile } from "../src/api-drift/comparator.js";
import { findAffectedConsumers, normalizeApiPath } from "../src/api-drift/consumers.js";
import { runApiDriftAnalysis } from "../src/api-drift/test-generator.js";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("API Drift Intelligence", () => {
  it("detects breaking changes between sample baseline and candidate OpenAPI specs", () => {
    const baseline = loadOpenApiFile("examples/openapi/baseline.yaml");
    const candidate = loadOpenApiFile("examples/openapi/candidate.yaml");
    const changes = compareOpenApiSpecs(baseline, candidate);

    expect(changes.some((c) => c.kind === "method_removed" && c.method === "DELETE")).toBe(true);
    expect(changes.some((c) => c.kind === "required_param_added" && c.field === "tenantId")).toBe(true);
    expect(changes.some((c) => c.kind === "field_removed" && c.field === "customerEmail")).toBe(true);
    expect(changes.some((c) => c.kind === "field_type_changed" && c.field === "totalAmount")).toBe(true);
    expect(changes.some((c) => c.kind === "enum_value_removed" && c.before === "cancelled")).toBe(true);
    expect(changes.some((c) => c.kind === "field_added" && !c.breaking && c.field === "trackingUrl")).toBe(true);
  });

  it("identifies affected consumers and writes regression tests", () => {
    const dir = mkdtempSync(join(tmpdir(), "dg-drift-"));
    tempDirs.push(dir);
    writeFileSync(
      join(dir, "consumer.ts"),
      `export async function fetchOrder() { return fetch("/v1/orders"); }\nexport const email = (o: any) => o.customerEmail;\n`,
      "utf8"
    );

    const outTest = join(dir, "drift-regression.test.ts");
    const report = runApiDriftAnalysis({
      baselinePath: "examples/openapi/baseline.yaml",
      candidatePath: "examples/openapi/candidate.yaml",
      consumerScanDir: dir,
      workspaceRoot: dir,
      outputTestPath: outTest
    });

    expect(report.breakingChanges).toBeGreaterThanOrEqual(4);
    expect(report.consumers.some((c) => c.filePath === "consumer.ts" && c.match.includes("customerEmail"))).toBe(true);
    expect(findAffectedConsumers(dir, [], dir)).toHaveLength(0);

    const generated = readFileSync(outTest, "utf8");
    expect(generated).toContain("API Contract Drift Regression Guard");
    expect(generated).toContain(`toBe(${report.breakingChanges})`);
  });

  it("normalizes API paths linearly without regex or for-loop index mutation", () => {
    expect(normalizeApiPath("/users/{id}")).toBe("/users");
    expect(normalizeApiPath("/users/{userId}/posts/{postId}")).toBe("/users//posts");
    expect(normalizeApiPath("/users/{id")).toBe("/users/{id");
    expect(normalizeApiPath("/users/profile")).toBe("/users/profile");
    expect(normalizeApiPath("")).toBe("");
  });
});
