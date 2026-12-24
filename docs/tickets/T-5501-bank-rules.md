# T-5501 · Bank rules that remember

**Asked by the PO (2026-12-23, pick K1):** "Say once that “UPI RAMESH” is rent. Next month those lines fill themselves in."

**Module:** M2 Statement Engine · **Portal:** User · **Migration:** 0088

## What it does

1. "Add against party" has a tick box, **Remember this for next time**. The words are suggested from the lines chosen and can be changed.
2. **Bank statements, Rules** lists the rules: add, change, pause, delete, and "Fill waiting lines now". The dialog shows which waiting lines would match before saving.
3. A rule looks for words, and can be limited to money in or out, one bank account and an amount range.
4. New statement lines are filled in when the file has been read. Each one carries a "Rule: ..." tag, and the list can show only those.

## Rules of the feature

- Plain word matching. Every word must be on the line as a whole word. No AI.
- A rule never posts. A person still checks and posts the lines (HANDOFF section 9).
- The most exact rule wins. If two equally exact rules point to different places, the line is left for a person.
- Lines a person has assigned, possible duplicates and posted lines are never touched.
- A rule whose account or party is no longer in use fills nothing, and says so.

## API

`GET/POST /statement/rules`, `POST /statement/rules/preview`, `POST /statement/rules/apply`, `PUT/PATCH/DELETE /statement/rules/:id`. Read: `statement.view`. Everything else: `statement.edit`.

## Tests

`bank-rule-match.test.ts`, `bank-rules-t5501.test.ts` (server), `bankRules.test.tsx` (screens), the permission matrix.
