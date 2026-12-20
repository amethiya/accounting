# BooksERP — orchestrator instructions

This file is for whichever Claude Code session is driving the repo. Read it first, every session.

**Read next, in order:** `HANDOFF.md` (stack, architecture, rules that must never be broken — §9), `PROGRESS.md` (what's done, what's in flight, decisions taken), `docs/open-questions.md` (things intentionally left unresolved).

**Folder layout:** `Backend/api` (Node/Fastify), `Backend/parser` (Python/FastAPI, document extraction only), `Frontend/web` (user portal), `Frontend/admin` (admin portal), `packages/*` (shared code — `shared`, `ui`, `theme`, `config`), `docs/` (PRD, tickets, open questions), `knowledge-base/` (Obsidian vault — feature-to-feature map, open as a vault to browse the graph).

**How work gets built:** follow `.claude/skills/feature-workflow/SKILL.md` for every feature — it defines the ticket-first sequence and which agent does which step. Don't skip straight to implementation. Use `.claude/skills/coding-standards/SKILL.md` for a fast lookup of HANDOFF's rules while writing or reviewing code. Use `.claude/skills/obsidian-update/SKILL.md` at the end of every ticket, alongside the `PROGRESS.md` update, to keep the knowledge base honest.

**Agents** (`.claude/agents/`): `architect` (opus, plans/tickets/reviews proposals), `backend-dev` / `frontend-dev` / `parser-dev` (sonnet, implement one ticket), `test-engineer` (sonnet, tests), `reviewer` (opus, final gate — nothing is "done" until it passes), `scaffolder` (haiku, mechanical boilerplate only), `knowledge-curator` (sonnet, keeps `knowledge-base/` grounded in the PRD and current build state). Use these names when delegating so progress is traceable.

**Resuming after a restart or a new session (PO instruction, 2026-10-23):** don't wait to be asked. Read `PROGRESS.md` (short; "How to resume"), then `docs/build-log.md` (the last line per ticket is its state), then `knowledge-base/Feature Status Register.md`, then `git status`. Pick up from there:
- **Built, but no reviewer verdict:** re-run `reviewer`.
- **Build started, not finished:** re-run the implementing agent and tell it to continue from the files on disk.
- **Reviewer PASS, but uncommitted:** commit it.

Then continue the build sequence (`docs/product-plan.md` §9) one module at a time, through the subagents listed below.

**Decision policy (PO instruction, 2026-10-24 evening, the latest):** never pause, ask or skip.
- **Small and medium decisions:** decide them yourself, logged in `DECISIONS.md` with a one-line reason.
- **Big decisions:** build them on the safest recommended option too, kept isolated so they're cheap to change. Log each in `docs/big-decisions.md` (status built-on-recommendation) and in the PO artifact https://claude.ai/artifact/NADnQ2y4vGDu29BPfPrXaG (db `questions`). The PO answers there (db `answers`), and every changed answer becomes a follow-up ticket.

Also in force:
- Build both portals end to end: `Frontend/web` (user) and `Frontend/admin` (admin).
- Professional UI per `docs/design-system.md`.
- Every feature registers in the feature-search registry, with synonyms and a how-to guide.
- Verify end to end with live checks (unit test suites stay paused).
- **No Playwright / browser testing (PO instruction, 2026-10-29 midday, overrides any prompt that asks for it):** until the PO's testing round after Branding, Dashboard and Audit log are built, do not open Playwright or any browser. Builders and reviewers verify web/admin screens by walking each acceptance criterion in code plus lint, typecheck, build, i18n:check and the registry check; backend criteria may still be checked live against the API (curl) on a scratch stack. A reviewer must not fail a ticket for a missing browser check.

The older decision sheet (https://claude.ai/artifact/3MRGKvT4g4iAvWeUgXfpdX) holds the earlier defaults; `scripts/decision-sheet-export.py` feeds it.

**Never restate HANDOFF.md's rules here** — that file is the source of truth; this file only routes to it.
