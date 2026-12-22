# DRIFTGUARD AI — SonarQube Cloud Evidence

- **Host:** `https://sonarcloud.io`
- **Organization:** `mohan25355`
- **Project Key:** `mohan25355_DRIFTGUARD-AI`
- **Project URL:** `https://sonarcloud.io/project/overview?id=mohan25355_DRIFTGUARD-AI`
- **Visibility:** `public` (bound to GitHub `mohan25355/DRIFTGUARD-AI`, Automatic Analysis enabled)
- **Auth Validation:** `HTTP 200 {"valid":true}` (token never printed or committed)

## Before → After Verification on `main`

| Metric | Baseline (`31788b9`, `AaKcw_J2YLW8fkautVUP`) | Final (`65feb10`, `AaKdjDss9Ao4F0tsd6DB`) |
| --- | --- | --- |
| **Quality Gate (`branch=main`)** | `NONE` | **`OK` (PASSED — 5/5 conditions green)** |
| **Open Issues Total** | `15` | **`1`** (−93.3%) |
| **Bugs** | `2` | **`0`** (`bestValue: true`) |
| **Vulnerabilities** | `8` | **`0`** (`bestValue: true`) |
| **Security Hotspots** | `0` | **`0`** (`bestValue: true`) |
| **Code Smells** | `5` | **`1`** (`typescript:S2310`, `src/api-drift/consumers.ts:64`) |
| **Duplicated Lines Density** | `0.8%` | `0.8%` (`0.0%` on new code) |
| **Lines of Code (`ncloc`)** | `5,200` | `5,276` |

## Quality Gate Conditions (`AaKdjDss9Ao4F0tsd6DB`, `2026-12-22T11:39:02+0000`)

- `new_reliability_rating`: **`1` (A)** — `OK`
- `new_security_rating`: **`1` (A)** — `OK`
- `new_maintainability_rating`: **`1` (A)** — `OK`
- `new_duplicated_lines_density`: **`0.0%`** (threshold `≤ 3%`) — `OK`
- `new_security_hotspots_reviewed`: **`100.0%`** — `OK`

## Live Transition Captured During 6-Hour Omega Run

The running unattended Night Shift daemon (`runs/night-shift-2026-12-22T08-36-23-528Z.jsonl`) observed this transition live with zero restarts:
- First `31` SonarCloud fetches: `15` open issues, Quality Gate `NONE` (Guardian honestly stayed fail-closed for `30` checks)
- Next `33` SonarCloud fetches: `1` open issue, Quality Gate `OK` (Guardian automatically flipped to `30` overall `PASSED` checks!)
