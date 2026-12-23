---
tags: [module, backend, ai]
status: built
---

# AI Assistant

**Purpose (PRD §4.16, "helping users find and do things by just asking"):** New note — the PRD gives this real, distinct shape and HANDOFF §6.3 confirms it stays in Node ("LLM calls are plain HTTP and pgvector search is plain SQL — Python adds nothing there"), but no knowledge-base note existed for it. A user can ask in plain language ("how do I make an e-invoice?", "show me how to reconcile the bank"), get an answer grounded in the product's own help content, and get taken to the right screen with a step-by-step highlighted walkthrough. **The assistant only ever guides to actions the user's role allows** — it must consult [[RBAC]]'s effective permissions the same way the UI does, not bypass them.

**v1 scope is explicitly guide-level only** (PRD §4.16, HANDOFF §8 Phase 7 milestone): navigation and walkthroughs. Later versions (PRD's own "later" list, not v1): form-fill help, doing tasks on request (with confirmation), and natural-language reports.

**Architecture (PRD §7.4, HANDOFF §6.3):** LLM API + RAG over the product's own help content; tool calling; embeddings stored in `pgvector` in the same PostgreSQL database (not a separate vector store). Grounded answers, not open-ended generation — the PRD's risk register (§11.2) rates "AI gives wrong guidance / data privacy" as **Medium** impact and answers it with, verbatim: "Answers grounded in our help content; assistant guides only in v1 and respects roles; minimal data to the LLM; in-region model option."

## Distinct from the Statement Engine's own "learning" (don't conflate the two)

[[Statement Engine]]'s categorization "learns" from saved rules and past CA groupings (PRD §3.3) — that's pattern/rule matching over one company's transaction history, scoped per company, no natural-language surface. This module is a conversational, RAG-over-help-content assistant with a UI presence across the whole product. They may end up sharing LLM/embedding infrastructure (both need an LLM API and both could use `pgvector`), but they answer different questions and have different data-privacy shapes — worth an explicit `architect` decision on shared infra vs. separate, not an assumption either way.

## v1 vs. later, precisely (PRD §4.16 + §9's post-v1 list)

**v1 (this module's actual scope):** ask in plain language ("how do I make an e-invoice?", "show me how to reconcile the bank") → an accurate answer grounded in the product's own help → taken to the right screen with a step-by-step highlighted walkthrough → only ever guides to actions the user's role allows.

**Explicitly later, not v1 (PRD's own phrasing):** "form-fill help, doing tasks on request (with confirmation), and natural-language reports" (§4.16); the broader post-v1 list in §9 adds "deeper AI (form-fill, agentic actions, NL reports)" alongside unrelated post-v1 items (UPI/QR payment collection, payment reminder automation, TDS, GSTR e-filing) — those other post-v1 items aren't AI Assistant scope at all, just listed in the same paragraph.

**Ships in Milestone M5** (PRD §9: "Inventory & warehouses, one-click BRS + cheque register, receipt scanning, AI assistant (guide level), dashboard KPIs" — 6–8 weeks indicative), alongside [[Banking]] and [[Inventory]] work, not alongside the other CA/platform-tier modules in M4.

**Lives in:** `Backend/api/src/modules/assistant`, matching in `packages/shared/src/feature-registry/ask.ts`, screen `/ask`.

**Built (T-5304):** Matches a question to the feature registry guides on the server, limited by the person's permissions. No pgvector: about 115 short guides need none. Nothing is stored. Not built from the PRD's v1: highlighting the steps on the target screen. **Feature record:** `docs/features/ai-assistant/v2.md`

**Depends on:** [[RBAC]] (must only surface/guide to actions the caller's role permits), effectively read access across most modules (to ground answers), the same LLM/embedding infrastructure as [[Statement Engine]]'s "learning" categorization (worth checking with `architect` whether these should share infrastructure or stay separate)

**Used by:** every frontend page, as a persistent assistant surface — see HANDOFF §4.3's page list; likely a `widgets/` or `shared/` level component, not page-specific

**Permission module key:** not yet defined — likely doesn't need its own module key if it strictly defers to the permissions of whatever it's guiding toward, worth an `architect` call when this phase starts.

**Status:** Built as Ask for help (T-5304), with a local stand-in instead of a language model.

**Portal:** User Portal — PRD §4.16 scopes it to helping a user do their work; no admin-portal assistant in v1.

**Build sequence:** Phase 7 (HANDOFF §8 / roadmap §4.1); still has no permission-module key — a flagged gap needing a decision before the Phase 7 ticket (roadmap §6.3 item 3).
