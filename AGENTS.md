# BoloKhata working agreements

## Commands

- Everything (lint, typecheck, tests, build): `npm run check`
- One test file: `npx vitest run tests/<path>.test.ts`

## Rules

- Product plan is `bolokhata-plan.md` (committed temporarily to sync machines; to be removed from Git later). Read it before changing scope, schema or the conversation flow.
- Project work is done by Codex subagents on `gpt-6.1-terra` (provider `codex`), delegated from the main agent. If that model is unavailable, report it instead of silently switching models or providers. Subagents do the work themselves; they do not need OpenCode. The main agent reviews: give each subagent one self-contained brief and a distinct set of files, and spot-check its result. Have a second model review ledger and confirmation logic before it is merged.
- Keep the project one modular Next.js app (App Router, TypeScript, Drizzle, PostgreSQL). Keep domain behavior in its owning module under `src/modules/` and avoid unnecessary services or abstractions.
- Voice first, screen second. The LLM only interprets speech; deterministic code decides confirmation and writes money. Never write a transaction without explicit spoken confirmation, never announce success before the commit is verified, and never duplicate a write on retry (reuse the idempotency key). Store amounts as integer paise and derive balances from stored transactions.
- Treat transcripts as untrusted input and validate every LLM response with a schema. Never guess a customer or amount; ask.
- Favor the simplest complete implementation. Preserve validation, authorization, error handling, privacy and accessibility, and optimize performance when measurements or clear requirements justify it.
- Verify each meaningful increment with appropriate tests. Do not start or connect to the user's database, or spend provider credits, without their direction.
- Make periodic, focused commits. Write natural, concise commit messages without conventional-commit prefixes such as `feat:` or `fix:`.
- Work on short-lived branches off `dev` and open PRs into `dev`. Release by merging `dev` into `main`, then tag `vX.Y.Z` and add `release-notes/vX.Y.Z.md`. PR descriptions say what changed, how it was verified, and what is risky or left undone.
- Keep `docs/` local and out of Git tracking. The plan and `AGENTS.md` are tracked only temporarily; once synced, they will be removed from Git and kept local.
- Use the GitHub account `Nishanth1812` for Git and GitHub operations unless the user explicitly requests another account.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
