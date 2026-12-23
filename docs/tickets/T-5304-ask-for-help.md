# T-5304: Ask for help

**Module:** M24 AI assistant · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** the feature registry (T-4101). **Migration:** none.

## Goal

A person types "how do I…" in English, Hindi or Hinglish and gets the steps and a link to the right screen, only for things their role allows.

## Decisions

| # | Decision |
|---|---|
| D1 | The feature registry is the help corpus: every feature already has a guide in English and Hindi, and a new feature is answered as soon as it registers. |
| D2 | Matching is by words, weighted by how rare they are (`feature-registry/ask.ts`), not pgvector. About 115 short guides do not need an embedding model, and there is none to run locally. |
| D3 | The language model is behind `LlmProvider`. Only the local stand-in exists: it takes the best guide and answers in the guide's own words. No model service is connected. |
| D4 | A model may pick a guide and word the reply. Steps always come from the guide, and a guide it was not given is ignored. |
| D5 | The provider receives the question and up to four guides. No company data, no name, no ids. |
| D6 | Questions and answers are not stored or logged. |
| D7 | Every signed-in person may ask (Q-AI-01). Guides are filtered on the server by mode, permission, side and switched-on features. |
| D8 | When nothing fits well enough it says so. |

## Endpoint

`POST /assistant/ask` `{ question, language }`, self-service, 20 a minute.

## Scope: out

Highlighting the steps on the target screen, answers about the company's own figures, conversation memory, doing things for the person, admin portal.

## Acceptance criteria

1. A common question gets the right guide's steps and a link.
2. A role is never guided to a screen it cannot open.
3. A question about something else gets "could not find", not a guess.
4. The reply follows the chosen language.
5. A model cannot add a guide or steps, and sees no company data.
