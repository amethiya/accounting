# T-4215: Web — banking UX fixes from the M8 review

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web`
**Depends on:** T-4206 (API messages/warnings), T-4214 (web chain: banking widgets and i18n).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4216.
**Source:** non-blocking reviewer findings, `docs/progress-history.md` "2026-10-25 — Step 16" (T-1603, T-1611, T-1612, T-1613).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

Stop banking screens from offering actions that the server will refuse, and tidy the rough edges reviewers saw: bounce/presented buttons for a client whose books are controlled by their CA, disabled-button tooltips that never show, users dropped on the receipt page instead of back on the invoice, a duplicated dialog effect, and "on account" shown for ledger counterparties.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Practice control.** In the cheque register (`widgets/cheque-register`) and the banking document page, hide **Bounce**, **Mark presented** and **Unmark** (and the void/reallocate actions if not already) when the posted-change gate would refuse the caller — use the same capability source the other screens use (review status / `capabilities` from the API); show a one-line hint "Your accountant handles changes to posted entries for this company." The bounce **preview** stays available for viewing. | T-1613 finding: error only after Confirm. |
| D2 | **Disabled-button tooltips.** Wrap disabled **Save & post** / **Post** buttons in the `Tooltip` from `packages/ui` with a focusable wrapper so the reason shows on hover and keyboard focus (T-1611 D5). Apply in banking entry widgets only. | Browsers don't fire hover on disabled buttons. |
| D3 | **Back to the invoice.** When **Record receipt/payment** was opened from an invoice/bill/expense (prefill query), after a successful post navigate back to that document (with a success toast "Receipt RV/… recorded") instead of the banking document page; keep "View receipt" in the toast. | T-1612 finding. |
| D4 | **Bounce dialog**: merge the two effects that both set the charges ledger default into the open effect (T-1613). Use the readable bounce-charges message from T-4206 (map the new code if T-4206 added `BANKING_CHEQUE_CHARGES_NOT_ALLOWED`). | Cleanup + readable error. |
| D5 | **On account for ledger counterparties**: banking lists and detail show "On account" only when `counterpartyKind === 'party'` (T-1603 finding: `onAccountAmount` equals the amount for ledger documents). | Wrong label. |
| D6 | **Review warnings**: banking review items show the new save-mode warnings from T-4206 D2 with their params filled (uses the shared warning cell; if T-4217 has not fixed param interpolation yet, pass params here for the banking cells only). | T-1605 finding surfaced. |
| D7 | Remove the web `errors.json` key `BANKING_DECISION_PENDING` (en + hi) if no code references it; tell `DECISIONS.md` so T-4206's catalog comment can be acted on later. | Dead copy. |

## Scope: in

D1–D7 within banking widgets/pages/entities and banking i18n.

## Scope: out

Backend. Settle-on-account (done in T-4213). Non-banking review UI (T-4217).

## Data changes / Endpoints

None. Uses existing banking endpoints and `capabilities`/review status reads.

## Permission keys

Unchanged UI gates: `banking.view`, `banking.create`, `banking.edit`, `banking.approve`, `banking.delete`, plus the posted-change gate state.

## Acceptance criteria

1. As the client owner of practice-controlled Company A, the cheque register shows no Bounce/Mark presented/Unmark actions and shows the hint; as CA staff they show.
2. Hovering or tabbing to a disabled Post shows the reason.
3. From an invoice, Record receipt → post → you land back on the invoice with the toast; the panel shows the receipt.
4. A ledger-counterparty receipt never shows "On account".
5. A submitted receipt competing for the same invoice shows the pending-elsewhere warning with numbers filled.
6. lint, typecheck, build, i18n:check pass; 360 px, dark OK.

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack as the Company A client owner and a CA staff user; Playwright closed after. Stop your processes by PID. Log build-start / build-done.
