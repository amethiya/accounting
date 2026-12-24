# <Feature Name> — v1

**Type:** Story
**Module / Epic:** <matching module in `knowledge-base/modules/` or `docs/feature-roadmap.md`>
**Portal:** User Portal | Admin Portal | Both | Shared foundation | Backend-only
**Status:** Done | Partial | Planned | Excluded
**Catalogue ID:** Mxx (see `docs/product-plan.md` §8) · **Tier:** T0–T4 · **Build step:** NN
**Built by ticket(s):** T-XXXX, T-YYYY (link into `docs/tickets/`)
**Version:** v1 — first shipped version
**Date shipped:** YYYY-MM-DD

## Summary

One or two plain-language sentences — what this feature does and who it's for. No jargon; a
non-engineer should understand it on first read.

## User story

As a **<role>**, I want to **<do something>**, so that **<benefit>**.

(Add more than one story if the feature genuinely serves more than one role differently — e.g.
one for the business user, one for the CA.)

## What it does — detailed description

A plain-language walkthrough of the feature end-to-end: what a user sees, what they click, what
happens behind the scenes, what the result looks like. Written for someone deciding *whether* to
change the requirement later, not for someone implementing it — that's what the ticket is for.

## What was built

- **Backend:** module, key services, what the API surface actually does
- **Frontend:** screens/pages touched, in which portal(s)
- **Database:** new tables/columns, migration(s)
- **Permissions:** permission key(s), which of the 16 roles can reach it

## Acceptance criteria (verified, not assumed)

Copy the shipped criteria from the ticket, and next to each, how it was actually verified (test
name, manual check, etc.) — matching `PROGRESS.md`'s existing "verification table, run not
assumed" style.

## Known gaps / open questions

Anything genuinely deferred or unresolved, with a pointer to its `docs/open-questions.md` entry
if it has one. Don't restate the whole ticket's scope-out list — just what a future requirement
change needs to know about.

## Version history

| Version | Date | What changed | Why |
|---|---|---|---|
| v1 | YYYY-MM-DD | Initial build | — |

---

## For a `Status: Planned` v1

Keep Summary, User story and Version history. Replace *What was built* and *Acceptance criteria* with:

- **Scope (planned):** In / Out lists, outline level.
- **Permission keys:** exact keys and scope, or the product-questions ID that decides them.
- **Main screens and endpoints (outline):** names and paths only; the ticket fixes the shapes.
- **Links:** `Depends on` and `Used by`, as links to the other features' `v1.md` files and matching `docs/product-plan.md` §8.

When the feature ships, write `v2.md` from the full template above. Do not edit the planned v1.
