# DRIFTGUARD AI — SonarQube Cloud Evidence

- **Host:** `https://sonarcloud.io`
- **Organization:** `mohan25355`
- **Project Key:** `mohan25355_DRIFTGUARD-AI`
- **Project URL:** `https://sonarcloud.io/project/overview?id=mohan25355_DRIFTGUARD-AI`
- **Visibility:** `public` (bound to GitHub `mohan25355/DRIFTGUARD-AI`, Automatic Analysis enabled)
- **Auth Validation:** `HTTP 200 {"valid":true}` (token never printed or committed)

## Baseline Analysis (`main` commit `31788b9`)

- **CE Task ID:** `AaKcw_J2YLW8fkautVUP` (`status: SUCCESS`, `2026-12-22T08:00:17+0000`)
- **Lines of Code (`ncloc`):** `5,200`
- **Bugs:** `2`
- **Vulnerabilities:** `8`
- **Code Smells:** `5`
- **Security Hotspots:** `0`
- **Duplicated Lines Density:** `0.8%`
- **Quality Gate (`branch=main`):** `NONE` (initial baseline scan; transitions to `OK`/`ERROR` on follow-up analysis after repairs are pushed)

## Real Open Issues Retrieved by Scout (`15` total)

- **2 SAFE (`typescript:S2871`):** `src/omega/state-store.ts:99`, `src/sonarqube/client.ts:164`
- **5 MODERATE (`typescript:S8786`):** `src/api-drift/consumers.ts:46-47`, `src/config/env.ts:126`, `src/sonarqube/client.ts:188`, `src/security/guard.ts:61`
- **8 HIGH (Escalated):** `src/server/api.ts:16` (`typescript:S5122` CORS), 5× `typescript:S4036` (`PATH` lookup), `.github/workflows/sonarcloud.yml:32` (`githubactions:S6505`), `.github/workflows/sonarcloud.yml:51` (`githubactions:S7637`)

*(Update this file after pushing approved Tirion repairs to `main` and recording the follow-up Quality Gate.)*
