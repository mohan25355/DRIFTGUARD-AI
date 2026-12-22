# DRIFTGUARD AI — Architecture Overview

**Team:** EAGLES EYE (Mohanasundaram B, Selvadharshini K)  
**Hackathon:** WeMakeDevs NIGHT SHIFT 2026  
**Tagline:** *"Your code works while you sleep. We make sure it still works when you wake up."*

## Multi-Agent Autonomous Loop

```mermaid
flowchart LR
  SQ["SonarQube Cloud (mohan25355_DRIFTGUARD-AI)"] --> SCOUT["SCOUT Agent"]
  OAPI["OpenAPI 3.x Specs"] --> SCOUT
  SCOUT -->|"Risk-ranked safe/moderate candidates"| ENG["ENGINEER Agent"]
  ENG -->|"Isolated driftguard/* branch"| TIR["Sonar Tirion CLI (gpt-5.4-nano, xhigh)"]
  TIR --> GUARD["GUARDIAN Agent"]
  GUARD -->|"typecheck, lint, build, vitest, git diff --check, Quality Gate"| CHK{"Passed?"}
  CHK -->|"Yes + Safe"| PR["GitHub Pull Request"]
  CHK -->|"No"| BLK["BLOCKED / Bounded Retry"]
  CHK -->|"High Risk"| HUM["Human Approval Queue"]
  SCOUT -.-> CP["Omega Checkpoints + Redacted JSONL Logs"]
  ENG -.-> CP
  GUARD -.-> CP
  CP --> UI["React Dashboard + Morning Report"]
```

## Real Sponsor Technologies

1. **Future AGI Omega (`@future-agi/omega-core@1.9.0`, `omega-sdk`, `omega-memory`)** — Orchestrates the multi-step workflow with `defineWorkflow`, `AgentWorkflowRunner`, `toolStep`, `agentStep`, and `workflow.checkpointed` events.
2. **Sonar Tirion CLI (`tirion 0.6.0.998`)** — Performs real code edits in `--mode build --access workspace` using verified GitHub Copilot routing (`Build: gpt-5.4-nano xhigh`, `Utility: gpt-4o-mini`, `Fallback: gpt-4.1`).
3. **SonarQube Cloud** — Connected to `https://github.com/mohan25355/DRIFTGUARD-AI` (`mohan25355_DRIFTGUARD-AI`, public, Automatic Analysis enabled). Feeds live open issues to Scout and enforces the Quality Gate via Guardian.
