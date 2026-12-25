# T-6301 · Customer and admin portals tested end to end

Both portals were used in a browser as a customer, an accountant, a partner and the platform team, wide and on a phone. Asked for by the PO on 2026-12-24. Every fault below is fixed and has a test.

## Customer portal
| Fault | Now |
| --- | --- |
| A customer could choose their own mobile number (or email) as password | Refused with `AUTH_PASSWORD_IS_LOGIN`: first sign-in, change, reset and joining by invitation |
| A reset link was used up when only the new password was refused | The same link can be tried again |
| A long file name lost its ending, so the download did not open; a `"` arrived as `%22` | `lib/file-name.ts` and `common/upload-name.ts`, used by every upload except bank statements' own name rule |
| "That is all" stayed on a month after its only paper was removed or asked for again | It ends, until somebody says it again |
| "What is sent" counted papers that must be sent again | Not counted |
| An approval could be asked with an answer-by date in the past | `SIGN_OFF_DUE_DATE_PAST` |
| A made-up address (`98…@mobile.invalid`) was shown for people who sign in with a mobile number | The number, in both portals |
| Several unusable files: only one reason was shown | Every file with its reason |
| "Forgot password" and "wrong password" spoke only of email | They fit a mobile number too |

## Admin portal
| Fault | Now |
| --- | --- |
| No message ever appeared ("Saved", "That did not work"): the message area was never put on the page | It is, in `main.tsx` |
| A stopped firm could still use its own desk through the API, and its people saw a plain error | `TENANCY_FIRM_STOPPED`; the app says "… is stopped". `/me/scopes` gives `stopped` |
| "Cancel this plan?" had two buttons called Cancel | "Go back" and "Cancel plan" |
| Recording a payment with a wrong date said "Enter the date" | "Choose a day from the bill date to today." |
| A firm whose partner is stopped was said to be unable to work, which is not so | The note says its accountants can still work |
| Income tax papers looked "not built" in the plan editor, but are open to all | "Open on every plan for now" |
| Search did not find "stop user"; the history said support access "comes later" | Both corrected |

Small ones: "1 results", "Choose" in an empty rate box, square corners under rounded windows.

## Tests
`automation-tests/tests/customer-*.spec.ts` (38) and `admin-billing`, `admin-customers`, `admin-team` (20), with `support/customer.ts` and `support/admin.ts`. What they cover: `automation-tests/TEST-PLAN.md`.
