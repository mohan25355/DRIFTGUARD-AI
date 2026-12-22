# DRIFTGUARD AI — Automated Verification Evidence

All commands were executed directly in the workspace and passed with exit code `0`.

| Check | Command | Result |
| --- | --- | --- |
| TypeScript check | `npm run typecheck` | **PASSED** (`0` errors) |
| ESLint | `npm run lint` | **PASSED** (`0` errors, `0` warnings) |
| Backend build | `npm run build` | **PASSED** (`dist/`) |
| Dashboard build | `npm run build:dashboard` | **PASSED** (`dashboard/dist/`, 252.33 kB bundle) |
| Unit & integration tests | `npm run test:coverage` | **PASSED** — `10/10` test files, `20/20` tests (`68.59%` stmts, `84.76%` funcs) |
| Live Tirion diff verification | `driftguard/sonar-safe-repairs` | **PASSED** — `typecheck=0`, `lint=0`, `build=0`, `test=0`, `git diff --check=0` |
| Live HTTP API check | `http://127.0.0.1:4100/api/*` | **PASSED** — all 8 API routes + `/` returned `HTTP 200` |
| Pull-the-plug crash recovery | `npm run crash-test` | **PASSED** — `SIGKILL` recovery verified (`scout_scan=1`, `engineer_patch=1`, `guardian_gate=2`, `succeeded`) |
