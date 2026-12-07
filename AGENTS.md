# RabbitTree Agent Rules (`AGENTS.md`)

Read and follow these rules on every task in this repository.

## 1. Git Commits & Pushes (Required on Every Change)
- **Always commit and push every change** to `origin main` as soon as the work is complete and verified — do not leave changes uncommitted or unpushed.
- **Write accurate, descriptive commit messages** that clearly explain what was changed and why (avoid vague messages like `"update"` or `"fix"`).
- **Verify before committing**: Run `npm run build && npm test` after code changes so broken builds or failing tests are never pushed.

## 2. Database & Local Server Safety
- **Do not wipe or reset** `data/rabbittree.db` unless explicitly requested.
- After building changes that affect `@rabbittree/shared`, `@rabbittree/web`, or `@rabbittree/api`, restart the local server (`PORT=3000 npm start`) if it is running so the preview reflects the latest build.

## 3. Additional Custom Rules
<!-- Add any extra project rules or preferences below -->
