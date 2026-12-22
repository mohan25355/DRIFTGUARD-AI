# DRIFTGUARD AI — Demo Video Production Kit (≤ 180s)

## Window Layout for Clean Recording (1920×1080)

- **Left Half:** Live Dashboard (`http://127.0.0.1:4100`) in Chrome (dark theme)
- **Right Half:** PowerShell terminal (font 14–16pt, clear high contrast, NO `.env` contents ever shown!)
- **Browser Tab 2:** `https://sonarcloud.io/project/overview?id=mohan25355_DRIFTGUARD-AI`
- **Browser Tab 3:** `https://github.com/mohan25355/DRIFTGUARD-AI`

## Recording Command (FFmpeg 9.1 — Installed)

```powershell
# Ensure output folder exists
New-Item -ItemType Directory -Force submission-assets | Out-Null

# Record desktop (press q to stop cleanly)
ffmpeg -f gdigrab -framerate 30 -i desktop -c:v libx264 -preset fast -pix_fmt yuv420p submission-assets/demo-raw.mp4

# Verify duration <= 180 seconds
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 submission-assets/demo-raw.mp4
```

*(Alternatively record with mic narration using Windows Game Bar `Win + Alt + R` or OBS Studio and export to `submission-assets/demo.mp4`.)*

## Exact 3-Minute Demo Sequence

| Timestamp | Screen | Narration / Key Caption |
| --- | --- | --- |
| `0:00–0:20` | Dashboard **Overview** | Introduce **DRIFTGUARD AI** by **EAGLES EYE** — autonomous overnight software reliability engineer. Tagline: *"Your code works while you sleep. We make sure it still works when you wake up."* |
| `0:20–0:50` | Dashboard **SonarQube Intel** + Tab 2 (`sonarcloud.io`) + terminal `npm run scout` | Show real `mohan25355_DRIFTGUARD-AI` project, live measures, and Scout ranking real issues into `SAFE`, `MODERATE`, and `HIGH` risk tiers. |
| `0:50–1:25` | Dashboard **Agent Command** + Tirion diff/session log | Show Omega coordinating Scout, Engineer, and Guardian; show real **Sonar Tirion** (`gpt-5.4-nano`, `xhigh`) applying minimal repairs on an isolated `driftguard/*` branch. |
| `1:25–1:55` | Terminal `npm run typecheck; npm run lint; npm test` + SonarCloud Quality Gate | Show Guardian independently verifying real exit codes and enforcing the SonarQube Cloud Quality Gate (never trusting agent claims). |
| `1:55–2:30` | Terminal `npm run crash-test` + Dashboard **Recovery Center** | Run live pull-the-plug test: hard-kill PID with `SIGKILL` mid-flight, restart, show checkpoint `superstep 2`, `scout_scan: 1`, `engineer_patch: 1`, `guardian_gate: 2`, `succeeded`. |
| `2:30–2:50` | Dashboard **Morning Report** + `runs/` JSONL | Show the genuine 6-hour night-shift log timestamps, verified repairs, blocked tasks, and pending approvals. |
| `2:50–3:00` | GitHub Repo (`mohan25355/DRIFTGUARD-AI`) | Close with Team **EAGLES EYE** — Mohanasundaram B & Selvadharshini K. |
