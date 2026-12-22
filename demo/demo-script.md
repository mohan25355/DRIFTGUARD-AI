# DRIFTGUARD AI — 3-Minute Demo Script (≤ 180s)

**Team:** EAGLES EYE (MOHANASUNDARAM B, SELVADHARSHINI K)  
**Target Duration:** 2m 55s (strictly under 180 seconds)  
**Rule:** Show **only genuine execution** — never stage, fabricate, or splice fake timestamps.

## Timeline

| Time | Segment | Visual | Voiceover |
| --- | --- | --- | --- |
| `00:00–00:20` | Problem & Identity | Dashboard Overview + tagline | "Every night teams leave behind code smells, bugs, and breaking OpenAPI changes. Meet DRIFTGUARD AI by EAGLES EYE — an autonomous overnight software reliability engineer. Your code works while you sleep. We make sure it still works when you wake up." |
| `00:20–00:45` | Real Tirion Usage | Terminal running `tirion --version` and a real headless `tirion --prompt` session modifying a safe file on an isolated `driftguard/*` branch | "DRIFTGUARD delegates real code repairs to Sonar's Tirion coding agent on isolated branches — never touching main, using bounded timeouts and strict `fail-on-ask` permissions." |
| `00:45–01:15` | Omega Multi-Agent Team | Dashboard Agent Command Center + `src/omega/workflow.ts` + live `npm run run:once` terminal | "Scout, Engineer, and Guardian run inside a real Future AGI Omega workflow (`@future-agi/omega-core`). Scout pulls SonarQube issues and detects OpenAPI drift, Engineer invokes Tirion, and Guardian enforces tests, builds, and quality gates." |
| `01:15–01:45` | Real Issue & SonarQube Gate | SonarQube Cloud project page + Dashboard SonarQube Intel + API Compatibility tab | "Here is the live SonarQube Cloud project connected to our public GitHub repo, our OpenAPI drift analysis identifying breaking changes and impacted consumers, and Guardian's Quality Gate check." |
| `01:45–02:25` | Pull-the-Plug Recovery | Terminal running `npm run crash-test` showing real `SIGKILL`, checkpoint superstep 2, resume counts (`scout_scan: 1, engineer_patch: 1, guardian_gate: 2`), and Dashboard Recovery Center | "Now the pull-the-plug test: we spawn a live Omega workflow, kill the OS process mid-flight with SIGKILL, and resume from disk. Scout and Engineer run exactly once — Guardian resumes cleanly with zero duplicated repairs." |
| `02:25–02:50` | 6-Hour Run & Morning Report | Real `runs/<night-shift>.jsonl` start/end timestamps + Dashboard Morning Report view | "After our unattended 6-hour night shift, DRIFTGUARD delivers this evidence-backed Morning Report with exact start/end timestamps, verified fixes, blocked items, pending approvals, and audit log references." |
| `02:50–03:00` | Team & Close | Dashboard Overview / GitHub repo URL | "We are EAGLES EYE — Mohanasundaram B and Selvadharshini K. DRIFTGUARD AI: reliable software while you sleep." |
