# Security Policy

## Reporting a Vulnerability

Please do not open a public issue containing credentials, tokens, or exploit details. Contact the maintainers (**EAGLES EYE**: MOHANASUNDARAM B, SELVADHARSHINI K) directly via the repository profile.

## Built-in Security Controls

- **Secrets Management:** All tokens (`SONAR_TOKEN`, `GITHUB_TOKEN`, LLM API keys) are loaded exclusively from environment variables. `.env` and `.driftguard/` are excluded via `.gitignore`.
- **Log Redaction:** `AuditLogger` redacts GitHub PATs, SonarQube tokens, OpenAI/Anthropic/Google API keys, bearer headers, and object fields matching sensitive key names before writing to JSONL.
- **Workspace Confinement:** File checks and edits are restricted to `DRIFTGUARD_WORKSPACE` via `resolveInsideWorkspace`. Modifications targeting `.env*` or `.git/` are blocked.
- **Protected Branch Enforcement:** `main`, `master`, and `production` are explicitly protected from automated checkout or pull request head mutations.
- **Command Allowlist:** Guardian only runs an explicit allowlist of verification commands (`npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, `npm run test:coverage`, `git diff --check`, `git status --short`).
- **Human Escalation:** Issues classified as `high` risk (vulnerabilities, security hotspots, blockers, auth/crypto/payment/migration/CI paths) are escalated to `awaiting_approval`.
