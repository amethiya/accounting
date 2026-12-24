# T-5901 · AI help: nine features on any AI company's key

**Asked by the PO (2026-12-24):** develop all nine AI features; the PO adds a key of any AI company later.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | The platform admin picks Claude, Claude on Amazon's servers in India, ChatGPT, Gemini or another company that answers the ChatGPT way. Plain HTTP, one file (`ai.providers.ts`) | changing company is a setting, not new code |
| 2 | Off until a key is entered and a try has worked. The key is encrypted and never shown again | customers never meet a wrong key; a key cannot leak through a screen |
| 3 | A customer must agree before anything of theirs is sent. An accountant may agree for them only by confirming written permission. It can be stopped at any time | the data belongs to the customer |
| 4 | AI only suggests. It fills forms and lists; a person saves, places or sends | wrong entries in books are costly |
| 5 | Two limits a month: all customers together, and one customer | no surprise bill |
| 6 | Two models: a cheap one for words, a more careful one for papers and the books check | cost |
| 7 | Customer names and amounts in reminders are filled in on the screen. "Ask about your clients" sends only the question; the filter runs on our side | send as little as possible |
| 8 | Every question is a row in `ai_runs` and is answered by a worker | a slow AI company never holds a page or a database connection |
| 9 | Speaking uses the microphone of the phone's keyboard | the browser's own speech recognition would send the sound to a third company |

## Endpoints

- Platform: `/admin/ai/…` (settings, key, try, switch, usage) and the "what to improve next" note.
- Everyone: `GET /ai/status`, `PUT /ai/agreement`, `GET /ai/runs/:id`, `GET /ai/latest`, `POST /ai/runs/:id/decision`.
- A company: `POST /ai/bill-read`, `/ai/photo-check`, `/ai/sale-words`, `/ai/bank-lines`, `/ai/runs/:id/apply-bank-lines`, `/ai/books-check`, `/ai/reminder-text`, `/ai/business-note`.
- An accounting firm: `POST /ai/client-question`, `GET /ai/client-answers/:id`.

Tables `ai_settings`, `ai_agreements`, `ai_runs` (migration 0120). `AI_API_URL` points at a stand-in AI in tests and local trials; leave it empty on a server.

## Checks

`ai.test.ts` (unit and integration, with a stand-in AI), `rbac-matrix-ai.test.ts`, `AiPage.test.tsx` (admin), and a screen test beside each web feature. **Not tried with a real AI company's key.** Not looked at in a browser (CLAUDE.md pauses it).
