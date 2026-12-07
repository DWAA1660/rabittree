# RabbitTree Agent Rules (`AGENTS.md`)

Read and follow these rules on every task in this repository.

## 1. Git Commits & Pushes (Required on Every Change)
- **Always commit and push every change** to `origin main` as soon as the work is complete and verified — do not leave changes uncommitted or unpushed.
- **Write accurate, descriptive commit messages** that clearly explain what was changed and why (avoid vague messages like `"update"` or `"fix"`).
- **Verify before committing**: Run `npm run build && npm test` after code changes so broken builds or failing tests are never pushed.

## 2. Database Migrations (Flawless, Zero-Data-Loss Upgrades)
- **Every schema or data change must migrate existing databases seamlessly on startup** without ever requiring a manual DB wipe or reset.
- **Keep `runMigrations(db)` in `apps/api/src/db.ts` 100% idempotent**:
  - New tables must use `CREATE TABLE IF NOT EXISTS ...` and indexes `CREATE INDEX IF NOT EXISTS ...`.
  - New columns on existing tables must be added via `ensureColumn(table, col, ddl)` with a safe `DEFAULT` (or nullable) so existing rows upgrade cleanly.
  - Any one-time data backfill, column rename, constraint change, or table rebuild must be registered as a numbered, transactional migration in `VERSIONED_MIGRATIONS` (tracked in `schema_migrations`) so it runs **exactly once** and rolls back cleanly on error.
  - Never run destructive `DROP TABLE` / `DELETE` statements that wipe user data.
  - When a real on-disk database (`data/rabbittree.db`) has pending versioned migrations, keep the automatic pre-migration `.bak` safety backup intact.
- **Verify migrations**: Ensure `npm run build && npm test` passes and that existing user data survives startup cleanly.

## 3. Database & Local Server Safety
- **Do not wipe or reset** `data/rabbittree.db` unless explicitly requested.
- After building changes that affect `@rabbittree/shared`, `@rabbittree/web`, or `@rabbittree/api`, restart the local server (`PORT=3000 npm start`) if it is running so the preview reflects the latest build.

## 4. Additional Custom Rules
<!-- Add any extra project rules or preferences below -->
