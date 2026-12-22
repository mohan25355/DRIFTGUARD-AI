# DRIFTGUARD AI — Evidence Index

## Published Historical Evidence (`main` @ `a168c9e`)

| Artifact | Path / URL | Description |
| --- | --- | --- |
| **6-Hour Night Shift Log** | `runs/night-shift-2026-12-22T08-36-23-528Z.jsonl` | `6h 03m 25s`, `1,024` events, `67` cycles, `502` checkpoints, `64` Sonar fetches, `62` Guardian checks (`--dry-run` monitoring mode) |
| **Final Morning Report (MD/JSON)** | `reports/latest.md`, `reports/latest.json` | Exact final handover summary (`status=completed`, `Quality Gate: OK`, `125` dry-run blocked tasks) |
| **Pull-the-Plug Recovery (Run 2)** | `runs/pull-the-plug-1797928557487.jsonl` | Real `SIGKILL` of PID `14084`, `superstep 2`, `scout=1`, `engineer=1`, `guardian=2`, `succeeded` |
| **Pull-the-Plug Recovery (Run 1)** | `runs/pull-the-plug-1797925287735.jsonl` | Real `SIGKILL` of PID `20132`, identical verified resume invariant |
| **Diagnostic Initial Crash Run** | `runs/pull-the-plug-1797925187922.jsonl` | Preserved honest initial failure prior to `supports: ["text"]` fix |
| **Live Tirion Repairs** | Commit `34a2e68` (`driftguard/sonar-safe-repairs`) | `5` files, `+48/-11`, resolved `2× S2871` bugs + `5× S8786` regex smells |
| **Security Hardening** | Commit `32df5af` | CORS restriction (`S5122`), `npm ci --ignore-scripts` (`S6505`), full SHA pin (`S7637`), fixed git path (`5× S4036`), mtime log sort |
| **SonarQube Cloud Summary** | `submission-assets/sonarqube-evidence.md` | Live `OK` Quality Gate, `15 → 1` open issues, `0` bugs, `0` vulnerabilities, `0` hotspots |
| **Demo Video** | `submission-assets/demo.mp4` | `131.32s`, `1920×1080` H.264 + AAC narration (`5.53 MB`), recorded mid-run (~`2.7h` elapsed) |
| **Architecture & Test Evidence** | `submission-assets/architecture.md`, `submission-assets/test-evidence.md` | Diagrams and verified test outputs |
| **Submission Fields** | `submission-assets/nightshift-submission-fields.md` | Copy-paste field reference |

## Isolated Non-Dry-Run Live-Proof Experiments (Preserved Locally in `%TEMP%\dg-live-proof-s2310\`)

1. `single-2026-12-22T15-09-05-189Z.jsonl` — `gpt-5.4-nano` (`xhigh`), `180s` timeout (`attempted=1, verified=0, blocked=1`)
2. `single-2026-12-22T15-12-58-325Z.jsonl` — `gpt-5.4-nano` (`medium`), `180s` timeout after regex edit (`attempted=1, verified=0, blocked=1`)
3. `single-2026-12-22T16-12-38-631Z.jsonl` — `gpt-5.4-nano` (`medium`), `300s` timeout, `25` tool calls (`attempted=1, verified=0, blocked=1`)
4. `single-2026-12-22T16-44-41-923Z.jsonl` — `gpt-4.1`, `verification_reminder=false`, `1m 02s` `incomplete` due to sandbox `npx` check (`attempted=1, verified=0, blocked=1`, semantic bug rejected)

*(None of these 4 local logs altered `main` or the published 6-hour log.)*
