import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";
import type { RecoveryEvent } from "../types/index.js";

export interface CrashTestResult {
  passed: boolean;
  dir: string;
  killedPid: number | undefined;
  killSignal: string | null;
  checkpointPhase: string;
  checkpointSuperstep: number;
  completedBeforeCrash: string[];
  nextAfterResume: string[];
  stepExecutionCounts: Record<string, number>;
  resumedStatus: string;
  output: unknown;
  recoveryEvent: RecoveryEvent;
}

const EFFECTS_FILE = (dir: string) => join(dir, "effects.jsonl");
const CHECKPOINT_FILE = (dir: string) => join(dir, "checkpoint.json");

function appendEffect(dir: string, step: string, phase: string): void {
  mkdirSync(dir, { recursive: true });
  appendFileSync(
    EFFECTS_FILE(dir),
    `${JSON.stringify({ timestamp: new Date().toISOString(), step, phase, pid: process.pid })}\n`,
    "utf8"
  );
}

export function readEffects(dir: string): { timestamp: string; step: string; phase: string; pid: number }[] {
  const f = EFFECTS_FILE(dir);
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as { timestamp: string; step: string; phase: string; pid: number });
}

function createCrashTestRunner(dir: string, mode: "hang-on-verify" | "complete") {
  const model = {
    id: "local-deterministic-crash-test-summary",
    supports: ["text"],
    generate: async (request: { messages: { role: string; content: string }[] }) => {
      const text = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
      return { content: `Recovery complete: ${text}`, finishReason: "stop" };
    }
  };

  const agentSpec = {
    id: "recovery-summarizer",
    name: "Recovery Summarizer",
    instructions: "Confirm recovery state using provided tool outputs.",
    model: model.id,
    tools: [] as string[]
  };

  const scoutTool = tool({
    name: "scout_scan",
    description: "Simulate durable step 1 (Scout scan).",
    inputSchema: { runId: "string" },
    execute: ({ runId }: { runId: string }) => {
      appendEffect(dir, "scout_scan", mode);
      return { runId, issuesFound: 2 };
    }
  });

  const engineerTool = tool({
    name: "engineer_patch",
    description: "Simulate durable step 2 (Engineer patch — must run exactly once).",
    inputSchema: { runId: "string" },
    execute: ({ runId }: { runId: string }) => {
      appendEffect(dir, "engineer_patch", mode);
      return { runId, patched: true, idempotencyKey: `patch-${runId}` };
    }
  });

  const guardianTool = tool({
    name: "guardian_gate",
    description: "Simulate durable step 3 (Guardian check — hangs during crash injection).",
    inputSchema: { runId: "string" },
    execute: async ({ runId }: { runId: string }) => {
      appendEffect(dir, "guardian_gate", mode);
      if (mode === "hang-on-verify") {
        await new Promise(() => setInterval(() => {}, 1000));
      }
      return { runId, gate: "OK" };
    }
  });

  const tools = new ToolRegistry();
  tools.register(scoutTool);
  tools.register(engineerTool);
  tools.register(guardianTool);

  const providers = new ProviderRegistry();
  providers.register(model as never);

  const runtime = new OmegaRuntime({ tools, providers });

  const workflow = defineWorkflow({
    id: "driftguard-pull-the-plug",
    name: "DRIFTGUARD AI Pull-the-Plug Recovery Verification",
    steps: [
      inputStep(),
      toolStep("scout_scan", "scout_scan", { arguments: { runId: "{{input.runId}}" } }),
      toolStep("engineer_patch", "engineer_patch", { arguments: { runId: "{{input.runId}}" } }),
      toolStep("guardian_gate", "guardian_gate", { arguments: { runId: "{{input.runId}}" } }),
      agentStep("summarize", agentSpec, {
        input: "Run {{input.runId}} gate={{nodes.guardian_gate.content.gate}} patched={{nodes.engineer_patch.content.patched}}."
      }),
      outputStep("final", { inputFrom: "nodes.summarize.content" })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [agentSpec],
    onEvent: (event: { kind: string; workflowRunId?: string; checkpoint?: unknown }) => {
      if (event.kind !== "workflow.checkpointed") return;
      const tmp = `${CHECKPOINT_FILE(dir)}.tmp`;
      writeFileSync(
        tmp,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          workflowRunId: event.workflowRunId,
          checkpoint: event.checkpoint
        }),
        "utf8"
      );
      renameSync(tmp, CHECKPOINT_FILE(dir));
    }
  });

  return { runner, workflow };
}

export async function runCrashTestChild(dir: string, runId: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const { runner, workflow } = createCrashTestRunner(dir, "hang-on-verify");
  await runner.run(workflow, { input: { runId } });
}

export async function executePullThePlugTest(options: {
  dir: string;
  runId?: string;
  childScriptArgs: { command: string; args: string[] };
}): Promise<CrashTestResult> {
  const { dir } = options;
  const runId = options.runId ?? `crash-test-${Date.now()}`;
  mkdirSync(dir, { recursive: true });

  const child = spawn(options.childScriptArgs.command, options.childScriptArgs.args, {
    stdio: "ignore",
    shell: false
  });

  const exited = new Promise<{ code: number | null; signal: string | null }>((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });

  const started = Date.now();
  while (!readEffects(dir).some((e) => e.step === "guardian_gate")) {
    if (child.exitCode !== null) {
      throw new Error(`Crash-test child exited unexpectedly with code ${String(child.exitCode)}`);
    }
    if (Date.now() - started > 30_000) {
      child.kill("SIGKILL");
      throw new Error("Timed out waiting for crash-test child to reach guardian_gate");
    }
    await new Promise((r) => setTimeout(r, 30));
  }

  child.kill("SIGKILL");
  const exitInfo = await exited;

  const savedRaw = JSON.parse(readFileSync(CHECKPOINT_FILE(dir), "utf8")) as {
    savedAt: string;
    workflowRunId: string;
    checkpoint: {
      phase: string;
      superstep: number;
      completedNodeIds: string[];
      nextNodeIds: string[];
      state: { input: { runId: string } };
    };
  };

  const { runner, workflow } = createCrashTestRunner(dir, "complete");
  const resumed = await runner.resume(
    workflow,
    { input: savedRaw.checkpoint.state.input },
    { checkpoint: savedRaw.checkpoint as never }
  );

  const effects = readEffects(dir);
  const counts: Record<string, number> = {};
  for (const e of effects) {
    counts[e.step] = (counts[e.step] ?? 0) + 1;
  }

  const passed =
    resumed.status === "succeeded" &&
    counts.scout_scan === 1 &&
    counts.engineer_patch === 1 &&
    (counts.guardian_gate ?? 0) >= 2;

  const recoveryEvent: RecoveryEvent = {
    timestamp: new Date().toISOString(),
    runId,
    previousCheckpointPhase: savedRaw.checkpoint.phase,
    previousSuperstep: savedRaw.checkpoint.superstep,
    resumedFromNodeIds: savedRaw.checkpoint.nextNodeIds,
    skippedCompletedNodeIds: savedRaw.checkpoint.completedNodeIds,
    reason: `Hard-killed child PID ${String(child.pid)} with ${exitInfo.signal ?? "SIGKILL"} during guardian_gate`,
    verified: passed
  };

  return {
    passed,
    dir,
    killedPid: child.pid,
    killSignal: exitInfo.signal,
    checkpointPhase: savedRaw.checkpoint.phase,
    checkpointSuperstep: savedRaw.checkpoint.superstep,
    completedBeforeCrash: savedRaw.checkpoint.completedNodeIds,
    nextAfterResume: savedRaw.checkpoint.nextNodeIds,
    stepExecutionCounts: counts,
    resumedStatus: resumed.status,
    output: resumed.output,
    recoveryEvent
  };
}
