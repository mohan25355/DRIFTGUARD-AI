import { readFileSync } from "node:fs";
import YAML from "yaml";
import type { ApiDriftChange } from "../types/index.js";

export interface OpenApiParameter {
  name: string;
  in: string;
  required?: boolean;
  schema?: { type?: string; enum?: unknown[] };
}

export interface OpenApiOperation {
  operationId?: string;
  summary?: string;
  parameters?: OpenApiParameter[];
  responses?: Record<string, unknown>;
}

export interface OpenApiSchema {
  type?: string;
  required?: string[];
  enum?: unknown[];
  properties?: Record<string, OpenApiSchema>;
  items?: OpenApiSchema;
  $ref?: string;
}

export interface OpenApiDocument {
  openapi?: string;
  info?: { title?: string; version?: string };
  paths?: Record<string, Record<string, OpenApiOperation>>;
  components?: {
    schemas?: Record<string, OpenApiSchema>;
  };
}

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "options", "head"]);

export function parseOpenApiSpec(content: string, sourcePath: string): OpenApiDocument {
  const trimmed = content.trim();
  const parsed = sourcePath.endsWith(".json") || trimmed.startsWith("{")
    ? (JSON.parse(content) as unknown)
    : (YAML.parse(content) as unknown);

  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Invalid OpenAPI specification: ${sourcePath}`);
  }
  return parsed as OpenApiDocument;
}

export function loadOpenApiFile(filePath: string): OpenApiDocument {
  return parseOpenApiSpec(readFileSync(filePath, "utf8"), filePath);
}

function compareSchemas(
  schemaName: string,
  base: OpenApiSchema,
  cand: OpenApiSchema,
  changes: ApiDriftChange[]
): void {
  const baseProps = base.properties ?? {};
  const candProps = cand.properties ?? {};
  const baseReq = new Set(base.required ?? []);
  const candReq = new Set(cand.required ?? []);

  for (const [field, baseProp] of Object.entries(baseProps)) {
    const candProp = candProps[field];
    if (!candProp) {
      changes.push({
        id: `schema:${schemaName}:field_removed:${field}`,
        kind: "field_removed",
        breaking: true,
        severity: "high",
        path: `#/components/schemas/${schemaName}`,
        schemaName,
        field,
        before: baseProp.type ?? "defined",
        after: undefined,
        description: `Field '${field}' was removed from schema '${schemaName}'.`
      });
      continue;
    }

    if (baseProp.type && candProp.type && baseProp.type !== candProp.type) {
      changes.push({
        id: `schema:${schemaName}:field_type_changed:${field}`,
        kind: "field_type_changed",
        breaking: true,
        severity: "high",
        path: `#/components/schemas/${schemaName}`,
        schemaName,
        field,
        before: baseProp.type,
        after: candProp.type,
        description: `Field '${schemaName}.${field}' changed type from '${baseProp.type}' to '${candProp.type}'.`
      });
    }

    if (Array.isArray(baseProp.enum) && Array.isArray(candProp.enum)) {
      const candEnum = new Set(candProp.enum.map(String));
      for (const value of baseProp.enum) {
        if (!candEnum.has(String(value))) {
          changes.push({
            id: `schema:${schemaName}:enum_removed:${field}:${String(value)}`,
            kind: "enum_value_removed",
            breaking: true,
            severity: "high",
            path: `#/components/schemas/${schemaName}`,
            schemaName,
            field,
            before: value,
            after: undefined,
            description: `Enum value '${String(value)}' was removed from '${schemaName}.${field}'.`
          });
        }
      }
    }
  }

  for (const field of Object.keys(candProps)) {
    if (!baseProps[field]) {
      const isRequired = candReq.has(field);
      changes.push({
        id: `schema:${schemaName}:${isRequired ? "required_field_added" : "field_added"}:${field}`,
        kind: isRequired ? "required_field_added" : "field_added",
        breaking: isRequired,
        severity: isRequired ? "moderate" : "low",
        path: `#/components/schemas/${schemaName}`,
        schemaName,
        field,
        before: undefined,
        after: candProps[field].type ?? "defined",
        description: isRequired
          ? `New required field '${field}' was added to schema '${schemaName}'.`
          : `Optional field '${field}' was added to schema '${schemaName}'.`
      });
    }
  }

  for (const reqField of candReq) {
    if (!baseReq.has(reqField) && baseProps[reqField]) {
      changes.push({
        id: `schema:${schemaName}:became_required:${reqField}`,
        kind: "required_field_added",
        breaking: true,
        severity: "moderate",
        path: `#/components/schemas/${schemaName}`,
        schemaName,
        field: reqField,
        before: "optional",
        after: "required",
        description: `Existing field '${schemaName}.${reqField}' became required.`
      });
    }
  }
}

export function compareOpenApiSpecs(baseline: OpenApiDocument, candidate: OpenApiDocument): ApiDriftChange[] {
  const changes: ApiDriftChange[] = [];
  const basePaths = baseline.paths ?? {};
  const candPaths = candidate.paths ?? {};

  for (const [pathKey, baseOps] of Object.entries(basePaths)) {
    const candOps = candPaths[pathKey];
    if (!candOps) {
      changes.push({
        id: `path:removed:${pathKey}`,
        kind: "endpoint_removed",
        breaking: true,
        severity: "high",
        path: pathKey,
        before: Object.keys(baseOps).filter((m) => HTTP_METHODS.has(m.toLowerCase())),
        after: undefined,
        description: `Endpoint '${pathKey}' was removed.`
      });
      continue;
    }

    for (const [method, baseOp] of Object.entries(baseOps)) {
      const m = method.toLowerCase();
      if (!HTTP_METHODS.has(m)) continue;
      const candOp = candOps[method] ?? candOps[m];
      if (!candOp) {
        changes.push({
          id: `method:removed:${m}:${pathKey}`,
          kind: "method_removed",
          breaking: true,
          severity: "high",
          path: pathKey,
          method: m.toUpperCase(),
          before: baseOp.operationId ?? m.toUpperCase(),
          after: undefined,
          description: `HTTP method '${m.toUpperCase()} ${pathKey}' was removed.`
        });
        continue;
      }

      const baseParams = new Map((baseOp.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));
      const candParams = new Map((candOp.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));

      for (const [paramKey, candParam] of candParams.entries()) {
        const baseParam = baseParams.get(paramKey);
        if (candParam.required && (!baseParam || !baseParam.required)) {
          changes.push({
            id: `param:required:${m}:${pathKey}:${paramKey}`,
            kind: "required_param_added",
            breaking: true,
            severity: "high",
            path: pathKey,
            method: m.toUpperCase(),
            field: candParam.name,
            before: baseParam ? "optional" : undefined,
            after: "required",
            description: `Required parameter '${candParam.name}' (${candParam.in}) added to ${m.toUpperCase()} ${pathKey}.`
          });
        }
      }

      for (const [paramKey, baseParam] of baseParams.entries()) {
        const candParam = candParams.get(paramKey);
        if (!candParam || !Array.isArray(baseParam.schema?.enum) || !Array.isArray(candParam.schema?.enum)) {
          continue;
        }
        const candEnum = new Set(candParam.schema.enum.map(String));
        for (const val of baseParam.schema.enum) {
          if (!candEnum.has(String(val))) {
            changes.push({
              id: `param:enum_removed:${m}:${pathKey}:${baseParam.name}:${String(val)}`,
              kind: "enum_value_removed",
              breaking: true,
              severity: "moderate",
              path: pathKey,
              method: m.toUpperCase(),
              field: baseParam.name,
              before: val,
              after: undefined,
              description: `Enum value '${String(val)}' removed from parameter '${baseParam.name}' on ${m.toUpperCase()} ${pathKey}.`
            });
          }
        }
      }
    }
  }

  for (const pathKey of Object.keys(candPaths)) {
    if (!basePaths[pathKey]) {
      changes.push({
        id: `path:added:${pathKey}`,
        kind: "endpoint_added",
        breaking: false,
        severity: "low",
        path: pathKey,
        before: undefined,
        after: Object.keys(candPaths[pathKey]).filter((m) => HTTP_METHODS.has(m.toLowerCase())),
        description: `New endpoint '${pathKey}' was added.`
      });
    }
  }

  const baseSchemas = baseline.components?.schemas ?? {};
  const candSchemas = candidate.components?.schemas ?? {};
  for (const [schemaName, baseSchema] of Object.entries(baseSchemas)) {
    const candSchema = candSchemas[schemaName];
    if (!candSchema) {
      changes.push({
        id: `schema:removed:${schemaName}`,
        kind: "field_removed",
        breaking: true,
        severity: "high",
        path: `#/components/schemas/${schemaName}`,
        schemaName,
        description: `Schema '${schemaName}' was removed from components.`
      });
      continue;
    }
    compareSchemas(schemaName, baseSchema, candSchema, changes);
  }

  return changes;
}
