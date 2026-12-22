# Contributing to DRIFTGUARD AI

Thank you for contributing to **DRIFTGUARD AI** (by EAGLES EYE).

## Workflow

1. Fork or branch from `main` using a descriptive branch name (never push unverified changes directly to `main`).
2. Keep changes minimal, focused, and strictly typed.
3. Never commit `.env`, API keys, tokens, private checkpoints (`.driftguard/`), or fabricated execution logs.
4. Run all checks before opening a pull request:
   ```bash
   npm run typecheck
   npm run lint
   npm run build:all
   npm test
   git diff --check
   ```
5. Document any integration assumptions clearly and distinguish live integrations from unconfigured local states.
